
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
  const [searchTerm, setSearchTerm] = useState(''); // For overall employee search
const [approverSearch, setApproverSearch] = useState([]);// For approver search in dialog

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
const getAvailableEmployees = (index) => {
  return employees
    .filter(emp => {
      if (emp._id === selectedEmployee) return false; // No self-approval
      return !approvers.slice(0, index).includes(emp._id); // No duplicates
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
      setEmployees(response.data);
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

  const formatApprovalChain = (chain) => {
    if (!chain || chain.length === 0) return 'Not set';
    return chain
      .sort((a, b) => a.level - b.level)
      .map(c => `Level ${c.level}: ${c.approver.name} (${c.approver.employeeId})`)
      .join(', ');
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
                  <TableHead>Approval Chain</TableHead>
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
          </motion.div>
        )}
        <Dialog open={!!selectedEmployee} onOpenChange={(open) => !open && setSelectedEmployee(null)}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>
                Editing Approval Chain for {employees.find(e => e._id === selectedEmployee)?.name}
              </DialogTitle>
            </DialogHeader>
            <form onSubmit={handleSubmit} className="space-y-4">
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
              {/* <div className="mb-2">
                <Label htmlFor="approverSearch">Search Approvers</Label>
                <Input
                  id="approverSearch"
                  type="text"
                  value={approverSearch}
                  onChange={(e) => setApproverSearch(e.target.value)}
                  placeholder="Search by name or ID..."
                  className="mt-1"
                />
              </div> */}
{Array.from({ length: numApprovals }).map((_, index) => (
  <div key={index}>
    <Label htmlFor={`approver${index + 1}`}>{`Approver ${index + 1}`}</Label>
    <Select
      value={approvers[index] || ''}
      onValueChange={(value) => handleApproverChange(index, value)}
      disabled={index > 0 && !approvers[index - 1]}
      required
    >
      <SelectTrigger id={`approver${index + 1}`} className="mt-1">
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
              setApproverSearch(prev => {
                const newSearch = [...(prev || [])];
                newSearch[index] = searchTerm;
                return newSearch;
              });
            }}
            value={approverSearch[index] || ''}
          />
        </div>
        {getAvailableEmployees(index)
          .filter(emp => 
            (emp.name?.toLowerCase() || '').includes((approverSearch[index]?.toLowerCase() || '')) || 
            (emp.employeeId?.toLowerCase() || '').includes((approverSearch[index]?.toLowerCase() || ''))
          )
          .map(emp => (
            <SelectItem key={emp._id} value={emp._id}>
              {emp.name} ({emp.employeeId})
            </SelectItem>
          ))}
      </SelectContent>
    </Select>
  </div>
))}
              <div className="flex space-x-4">
                <Button type="submit" disabled={saving || approvers.some(a => !a) || !isSequential()}>
                  {saving ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : null} Save Approval Chain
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

export default SetApprovalChain;
