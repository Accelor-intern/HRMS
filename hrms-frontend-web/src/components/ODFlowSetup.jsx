// Updated ODFlowSetup.jsx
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
import { Loader2, Eye } from 'lucide-react';
import ContentLayout from './ContentLayout';
import toast from 'react-hot-toast';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '../components/ui/dialog';

function ODFlowSetup() {
  const { user, loading: authLoading } = useContext(AuthContext);
  const navigate = useNavigate();
  const [employees, setEmployees] = useState([]);
  const [selectedEmployee, setSelectedEmployee] = useState(null);
  const flowKeys = ['hour', 'single_local', 'single_outstation', 'multiple_local', 'multiple_outstation', 'gatepass'];
  const [odFlows, setOdFlows] = useState(
    flowKeys.reduce((acc, key) => ({ ...acc, [key]: { odType: key === 'hour' ? 'hour' : key === 'gatepass' ? 'gatepass' : key.split('_')[0], subtype: key === 'hour' || key === 'gatepass' ? null : key.split('_')[1], approvalChain: [] } }), {})
  );
  const [approverSearch, setApproverSearch] = useState(
    flowKeys.reduce((acc, key) => ({ ...acc, [key]: [] }), {})
  );
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const [viewDetails, setViewDetails] = useState(null);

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
    const currentFlows = emp.odApprovalFlows || [];
    const updatedFlows = flowKeys.reduce((acc, key) => ({
      ...acc,
      [key]: { odType: key === 'hour' ? 'hour' : key === 'gatepass' ? 'gatepass' : key.split('_')[0], subtype: key === 'hour' || key === 'gatepass' ? null : key.split('_')[1], approvalChain: [] }
    }), {});
    currentFlows.forEach(flow => {
      const key = flow.odType === 'hour' ? 'hour' : flow.odType === 'gatepass' ? 'gatepass' : `${flow.odType}_${flow.subtype}`;
      updatedFlows[key] = {
        ...flow,
        approvalChain: flow.approvalChain.sort((a, b) => a.level - b.level)
      };
    });
    setOdFlows(updatedFlows);
    setApproverSearch(flowKeys.reduce((acc, key) => ({ ...acc, [key]: Array(updatedFlows[key].approvalChain.length).fill('') }), {}));
    setSelectedEmployee(emp._id);
    setError('');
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
      const index = level - 1;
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
      setOdFlows(prev => ({
        ...prev,
        [flowKey]: { ...prev[flowKey], approvalChain: prev[prevKey].approvalChain.map(c => ({ ...c })) }
      }));
      setApproverSearch(prev => ({ ...prev, [flowKey]: Array(prev[prevKey].length).fill('') }));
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
      if (approverIds.some(id => id === selectedEmployee)) {
        return `Self-approval not allowed in ${key.replace('_', ' ')} flow`;
      }
    }
    return null;
  };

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
      await axios.patch(`${import.meta.env.VITE_APP_API_URL}/employees/${selectedEmployee}/od-flows`, 
        { odApprovalFlows: flowsArray }, 
        { headers: { Authorization: `Bearer ${token}` } }
      );
      toast.success('OD flows updated successfully!');
      const response = await axios.get(`${import.meta.env.VITE_APP_API_URL}/employees`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      setEmployees(response.data);
      setSelectedEmployee(null);
      setError('');
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to update OD flows');
    } finally {
      setSaving(false);
    }
  };

  const getAvailableEmployees = (flowKey, index) => {
    return employees.filter(emp => {
      if (emp._id === selectedEmployee) return false;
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

  return (
    <ContentLayout title="OD Flow Setup ">
      <div className="max-w-7xl mx-auto">
        {error && (
          <motion.div
            initial={{ opacity: 0, y: -20 }}
            animate={{ opacity: 1, y: 0 }}
            className="bg-red-100 border border-red-400 text-red-700 px-4 py-3 rounded mb-6"
          >
            {error}
          </motion.div>
        )}
        <div className="mb-6">
          <Label htmlFor="search">Search Employees</Label>
          <Input
            id="search"
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Search by name or ID..."
            className="mt-4 w-full md:w-1/2"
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
          >
            <Table className="w-full border-collapse">
              <TableHeader className="bg-gray-100">
                <TableRow>
                  <TableHead className="border-b p-4 text-left">Name</TableHead>
                  <TableHead className="border-b p-4 text-left">Employee ID</TableHead>
                  <TableHead className="border-b p-4 text-left">OD Flows</TableHead>
                  <TableHead className="border-b p-4 text-left">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {employees
                  .filter(emp => 
                    (emp.name?.toLowerCase() || '').includes(searchTerm.toLowerCase()) || 
                    (emp.employeeId?.toLowerCase() || '').includes(searchTerm.toLowerCase())
                  )
                  .map(emp => (
                    <TableRow key={emp._id} className="hover:bg-gray-50">
                      <TableCell className="border-b p-4">{emp.name || 'N/A'}</TableCell>
                      <TableCell className="border-b p-4">{emp.employeeId || 'N/A'}</TableCell>
                      <TableCell className="border-b p-4">
                        {emp.odApprovalFlows && emp.odApprovalFlows.length > 0 ? (
                          emp.odApprovalFlows.map((flow, fIdx) => (
                            <div key={fIdx} className="mb-2">
                              <h5 className="font-semibold text-sm">
                                {flow.odType.charAt(0).toUpperCase() + flow.odType.slice(1)} 
                                {flow.subtype ? ` - ${flow.subtype.charAt(0).toUpperCase() + flow.subtype.slice(1)}` : ''}
                              </h5>
                              <p className="text-xs text-gray-600">
                                {flow.approvalChain.length} level(s) set
                              </p>
                            </div>
                          ))
                        ) : (
                          'Not set'
                        )}
                      </TableCell>
                      <TableCell className="border-b p-4">
                        <div className="flex gap-2">
                          <Dialog>
                            <DialogTrigger asChild>
                              <Button variant="outline" size="sm" onClick={() => setViewDetails(emp)}>
                                <Eye className="h-4 w-4 mr-2" /> View Details
                              </Button>
                            </DialogTrigger>
                            <DialogContent className="max-w-2xl max-h-[80vh] overflow-y-auto">
                              <DialogHeader>
                                <DialogTitle>
                                  Employee Details - {viewDetails?.name}
                                </DialogTitle>
                              </DialogHeader>
                              <div className="space-y-4">
                                {formatEmployeeDetails(viewDetails).map((detail, idx) => (
                                  <div key={idx} className="flex justify-between">
                                    <span className="font-medium">{detail.label}</span>
                                    <span>{detail.value}</span>
                                  </div>
                                ))}
                                <h4 className="font-semibold mt-4">OD Flows</h4>
                                {viewDetails?.odApprovalFlows?.length > 0 ? (
                                  viewDetails.odApprovalFlows.map((flow, fIdx) => (
                                    <div key={fIdx} className="mb-4">
                                      <h5 className="font-semibold">
                                        {flow.odType.charAt(0).toUpperCase() + flow.odType.slice(1)} 
                                        {flow.subtype ? ` - ${flow.subtype.charAt(0).toUpperCase() + flow.subtype.slice(1)}` : ''}
                                      </h5>
                                      <Table className="w-full">
                                        <TableHeader>
                                          <TableRow>
                                            <TableHead>Level</TableHead>
                                            <TableHead>Name</TableHead>
                                            <TableHead>Employee ID</TableHead>
                                          </TableRow>
                                        </TableHeader>
                                        <TableBody>
                                          {flow.approvalChain
                                            .sort((a, b) => a.level - b.level)
                                            .map((c, index) => (
                                              <TableRow key={index}>
                                                <TableCell>{c.level}</TableCell>
                                                <TableCell>{c.approver?.name || 'N/A'}</TableCell>
                                                <TableCell>{c.approver?.employeeId || 'N/A'}</TableCell>
                                              </TableRow>
                                            ))}
                                        </TableBody>
                                      </Table>
                                    </div>
                                  ))
                                ) : (
                                  <p>No OD flows set</p>
                                )}
                              </div>
                            </DialogContent>
                          </Dialog>
                          <Button 
                            onClick={() => handleEdit(emp)} 
                            className="bg-blue-800 text-white hover:bg-blue-900 text-sm px-3 py-1.5"
                          >
                            Edit
                          </Button>
                        </div>
                      </TableCell>
                    </TableRow>
                  ))}
              </TableBody>
            </Table>
          </motion.div>
        )}
        <Dialog open={!!selectedEmployee} onOpenChange={(open) => !open && setSelectedEmployee(null)}>
          <DialogContent className="max-w-3xl max-h-[80vh] overflow-y-auto">
            <DialogHeader>
              <DialogTitle>
                Editing OD Flows for {employees.find(e => e._id === selectedEmployee)?.name}
              </DialogTitle>
            </DialogHeader>
            <form onSubmit={handleSubmit} className="space-y-6">
              {flowKeys.map(flowKey => {
                const flow = odFlows[flowKey];
                const index = flowKeys.indexOf(flowKey);
                const showCopy = index > 0;
                return (
                  <div key={flowKey} className="p-4 bg-white rounded-lg shadow-sm border">
                    <div className="flex justify-between items-center mb-4">
                      <h4 className="text-lg font-semibold">{getFlowTitle(flowKey)}</h4>
                      {showCopy && (
                        <Button type="button" onClick={() => handleCopyFromAbove(flowKey)} variant="outline" size="sm">
                          Copy from above
                        </Button>
                      )}
                    </div>
                    {flow.approvalChain.map((chain, idx) => (
                      <div key={chain.level} className="flex items-center gap-4 mb-3">
                        <Label className="w-20">Level {chain.level}</Label>
                        <Select 
                          onValueChange={(val) => handleChangeApprover(flowKey, chain.level, val)}
                          value={chain.approver || ''}
                          disabled={idx > 0 && !flow.approvalChain[idx - 1].approver}
                          className="w-72"
                        >
                          <SelectTrigger>
                            <SelectValue placeholder="Select approver" />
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
                                <SelectItem key={emp._id} value={emp._id}>
                                  {emp.name} ({emp.employeeId})
                                </SelectItem>
                              ))}
                          </SelectContent>
                        </Select>
                        <Button variant="destructive" size="sm" onClick={() => handleRemoveLevel(flowKey, chain.level)}>
                          Remove
                        </Button>
                      </div>
                    ))}
                    {flow.approvalChain.length < 5 && (
                      <Button type="button" onClick={() => handleAddLevel(flowKey)} className="mt-2" size="sm">
                        Add Level
                      </Button>
                    )}
                  </div>
                );
              })}
              <div className="flex justify-end gap-4 mt-6">
                <Button type="submit" disabled={saving} className="bg-blue-800 text-white hover:bg-blue-900 px-6 py-2">
                  {saving ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : null} Save OD Flows
                </Button>
                <Button type="button" variant="outline" onClick={() => setSelectedEmployee(null)} className="px-6 py-2">
                  Cancel
                </Button>
              </div>
            </form>
          </DialogContent>
        </Dialog>
      </div>
    </ContentLayout>
  );
}

export default ODFlowSetup;