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
import { Checkbox } from '../components/ui/checkbox';
import { AuthContext } from '../context/AuthContext';
import { Loader2, Users, CheckCircle2, AlertCircle, Edit2 } from 'lucide-react';
import ContentLayout from './ContentLayout';
import toast from 'react-hot-toast';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '../components/ui/dialog';
import {
  Alert,
  AlertDescription,
  AlertTitle,
} from '../components/ui/alert';

function BulkODFlowSetup() {
  const { user, loading: authLoading } = useContext(AuthContext);
  const navigate = useNavigate();
  
  // State management
  const [departments, setDepartments] = useState([]);
  const [selectedDepartment, setSelectedDepartment] = useState('');
  const [employees, setEmployees] = useState([]);
  const [selectedEmployees, setSelectedEmployees] = useState([]);
  const [allEmployees, setAllEmployees] = useState([]); // Store all employees for reference
  
  const flowKeys = ['hour', 'single_local', 'single_outstation', 'multiple_local', 'multiple_outstation', 'gatepass'];
  const [selectedFlowTypes, setSelectedFlowTypes] = useState([]);
  const [selectedLevels, setSelectedLevels] = useState([]);
  
  const [bulkFlowConfig, setBulkFlowConfig] = useState({
    level1: '',
    level2: '',
    level3: '',
    level4: '',
    level5: ''
  });
  
  const [approverSearch, setApproverSearch] = useState({
    level1: '',
    level2: '',
    level3: '',
    level4: '',
    level5: ''
  });
  
  const [availableApprovers, setAvailableApprovers] = useState([]);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [previewMode, setPreviewMode] = useState(false);
  const [previewData, setPreviewData] = useState([]);

  const getFlowTitle = (flowKey) => {
    if (flowKey === 'hour') return 'Hour-Based OD';
    if (flowKey === 'gatepass') return 'Gate Pass';
    const [type, sub] = flowKey.split('_');
    return `${type.charAt(0).toUpperCase() + type.slice(1)} Day OD - ${sub.charAt(0).toUpperCase() + sub.slice(1)}`;
  };

  // Fetch departments
  useEffect(() => {
    const fetchDepartments = async () => {
      if (authLoading) return;
      if (!user) {
        navigate('/login');
        return;
      }

      try {
        const token = localStorage.getItem('token');
        const response = await axios.get(`${import.meta.env.VITE_APP_API_URL}/employees/departments`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        setDepartments(response.data);
      } catch (err) {
        console.error('Error fetching departments:', err);
        setError('Failed to fetch departments');
      } finally {
        setLoading(false);
      }
    };

    fetchDepartments();
  }, [authLoading, user, navigate]);

  // Fetch employees when department is selected
  useEffect(() => {
    const fetchEmployees = async () => {
      if (!selectedDepartment) {
        setEmployees([]);
        setAllEmployees([]);
        return;
      }

      setLoading(true);
      try {
        const token = localStorage.getItem('token');
        const response = await axios.get(
          `${import.meta.env.VITE_APP_API_URL}/employees/by-department/${selectedDepartment}`,
          { headers: { Authorization: `Bearer ${token}` } }
        );
        
        // Fetch full employee data with current OD flows
        const fullResponse = await axios.get(`${import.meta.env.VITE_APP_API_URL}/employees`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        
        const deptEmployees = fullResponse.data.filter(emp => 
          emp.department && emp.department._id === selectedDepartment
        );
        
        setEmployees(deptEmployees);
        setAllEmployees(deptEmployees);
        setSelectedEmployees([]);
        
        // Fetch available approvers (exclude employees from selected department)
        const approversResponse = await axios.get(`${import.meta.env.VITE_APP_API_URL}/employees`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        setAvailableApprovers(approversResponse.data.filter(emp => 
          emp.department && emp.department._id !== selectedDepartment
        ));
      } catch (err) {
        console.error('Error fetching employees:', err);
        setError('Failed to fetch employees');
      } finally {
        setLoading(false);
      }
    };

    fetchEmployees();
  }, [selectedDepartment]);

  // Handle employee selection
  const handleEmployeeSelection = (employeeId) => {
    setSelectedEmployees(prev => {
      if (prev.includes(employeeId)) {
        return prev.filter(id => id !== employeeId);
      } else {
        return [...prev, employeeId];
      }
    });
  };

  const handleSelectAll = () => {
    if (selectedEmployees.length === employees.length) {
      setSelectedEmployees([]);
    } else {
      setSelectedEmployees(employees.map(emp => emp._id));
    }
  };

  // Handle flow type selection
  const handleFlowTypeToggle = (flowKey) => {
    setSelectedFlowTypes(prev => {
      if (prev.includes(flowKey)) {
        return prev.filter(key => key !== flowKey);
      } else {
        return [...prev, flowKey];
      }
    });
  };

  const handleSelectAllFlows = () => {
    if (selectedFlowTypes.length === flowKeys.length) {
      setSelectedFlowTypes([]);
    } else {
      setSelectedFlowTypes([...flowKeys]);
    }
  };

  // Handle level selection
  const handleLevelToggle = (level) => {
    setSelectedLevels(prev => {
      if (prev.includes(level)) {
        return prev.filter(l => l !== level);
      } else {
        return [...prev, level];
      }
    });
  };

  const handleSelectAllLevels = () => {
    if (selectedLevels.length === 5) {
      setSelectedLevels([]);
    } else {
      setSelectedLevels([1, 2, 3, 4, 5]);
    }
  };

  // Handle approver selection for bulk config
  const handleBulkApproverChange = (level, approverId) => {
    setBulkFlowConfig(prev => ({
      ...prev,
      [`level${level}`]: approverId
    }));
  };

  // Generate preview
  const handleGeneratePreview = () => {
    if (selectedEmployees.length === 0) {
      setError('Please select at least one employee');
      return;
    }
    if (selectedFlowTypes.length === 0) {
      setError('Please select at least one OD flow type');
      return;
    }
    if (selectedLevels.length === 0) {
      setError('Please select at least one approval level');
      return;
    }

    // Validate that selected levels have approvers assigned
    const missingApprovers = selectedLevels.filter(level => 
      !bulkFlowConfig[`level${level}`]
    );
    if (missingApprovers.length > 0) {
      setError(`Please assign approvers for levels: ${missingApprovers.join(', ')}`);
      return;
    }

    setError('');

    // Generate preview data
    const preview = selectedEmployees.map(empId => {
      const employee = employees.find(e => e._id === empId);
      const currentFlows = employee.odApprovalFlows || [];
      
      // Create updated flows
      const updatedFlows = flowKeys.map(flowKey => {
        const flowType = flowKey === 'hour' ? 'hour' : flowKey === 'gatepass' ? 'gatepass' : flowKey.split('_')[0];
        const subtype = flowKey === 'hour' || flowKey === 'gatepass' ? null : flowKey.split('_')[1];
        
        // Find existing flow
        const existingFlow = currentFlows.find(f => 
          f.odType === flowType && 
          (subtype ? f.subtype === subtype : !f.subtype)
        );

        // Only update if this flow type is selected
        if (!selectedFlowTypes.includes(flowKey)) {
          return existingFlow || null;
        }

        // Build new approval chain
        let newChain = [];
        
        if (existingFlow) {
          // Start with existing chain
          newChain = [...existingFlow.approvalChain];
        }

        // Update only selected levels
        selectedLevels.forEach(level => {
          const approverId = bulkFlowConfig[`level${level}`];
          const existingIndex = newChain.findIndex(c => c.level === level);
          
          if (existingIndex >= 0) {
            // Update existing level
            newChain[existingIndex] = {
              level,
              approver: approverId
            };
          } else {
            // Add new level
            newChain.push({
              level,
              approver: approverId
            });
          }
        });

        // Sort by level and ensure sequential levels
        newChain.sort((a, b) => a.level - b.level);
        
        return {
          odType: flowType,
          subtype,
          approvalChain: newChain,
          isModified: selectedFlowTypes.includes(flowKey)
        };
      }).filter(flow => flow !== null);

      return {
        employeeId: employee.employeeId,
        employeeName: employee.name,
        originalFlows: currentFlows,
        updatedFlows
      };
    });

    setPreviewData(preview);
    setPreviewMode(true);
  };

  // Apply bulk update
  const handleApplyBulkUpdate = async () => {
    if (previewData.length === 0) {
      setError('No preview data available');
      return;
    }

    setSaving(true);
    const results = {
      success: [],
      failed: []
    };

    try {
      const token = localStorage.getItem('token');

      for (const preview of previewData) {
        const employee = employees.find(e => e.employeeId === preview.employeeId);
        
        try {
          // Merge with hidden entries (employees not in current view)
          const allCurrentFlows = [...(employee.odApprovalFlows || [])];
          
          // Create a map of updated flows
          const updatedFlowsMap = new Map();
          preview.updatedFlows.forEach(flow => {
            const key = flow.subtype 
              ? `${flow.odType}_${flow.subtype}` 
              : flow.odType;
            updatedFlowsMap.set(key, flow);
          });

          // Merge: keep existing flows that weren't modified
          const finalFlows = allCurrentFlows.map(existingFlow => {
            const key = existingFlow.subtype 
              ? `${existingFlow.odType}_${existingFlow.subtype}` 
              : existingFlow.odType;
            
            return updatedFlowsMap.get(key) || existingFlow;
          });

          // Add new flows that didn't exist before
          updatedFlowsMap.forEach((flow, key) => {
            const exists = finalFlows.some(f => {
              const fKey = f.subtype ? `${f.odType}_${f.subtype}` : f.odType;
              return fKey === key;
            });
            if (!exists) {
              finalFlows.push(flow);
            }
          });

          // Remove isModified flag before sending to API
          const cleanedFlows = finalFlows.map(({ isModified, ...rest }) => rest);

          await axios.patch(
            `${import.meta.env.VITE_APP_API_URL}/employees/${employee._id}/od-flows`,
            { odApprovalFlows: cleanedFlows },
            { headers: { Authorization: `Bearer ${token}` } }
          );

          results.success.push(preview.employeeId);
        } catch (err) {
          console.error(`Failed to update ${preview.employeeId}:`, err);
          results.failed.push({
            employeeId: preview.employeeId,
            error: err.response?.data?.message || err.message
          });
        }
      }

      // Show results
      if (results.success.length > 0) {
        toast.success(`Successfully updated ${results.success.length} employees`);
      }
      if (results.failed.length > 0) {
        toast.error(`Failed to update ${results.failed.length} employees`);
      }

      // Reset and refresh
      setPreviewMode(false);
      setPreviewData([]);
      setSelectedEmployees([]);
      setSelectedFlowTypes([]);
      setSelectedLevels([]);
      setBulkFlowConfig({
        level1: '',
        level2: '',
        level3: '',
        level4: '',
        level5: ''
      });

      // Refresh employee data
      const response = await axios.get(`${import.meta.env.VITE_APP_API_URL}/employees`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      const deptEmployees = response.data.filter(emp => 
        emp.department && emp.department._id === selectedDepartment
      );
      setEmployees(deptEmployees);
      setAllEmployees(deptEmployees);

    } catch (err) {
      console.error('Bulk update error:', err);
      setError('Failed to complete bulk update');
    } finally {
      setSaving(false);
    }
  };

  return (
    <ContentLayout title="Bulk OD Flow Setup">
      <div className="max-w-7xl mx-auto space-y-6">
        {/* Instructions Alert */}
        <Alert>
          <AlertCircle className="h-4 w-4" />
          <AlertTitle>Bulk Update Instructions</AlertTitle>
          <AlertDescription>
            1. Select a department<br/>
            2. Choose employees to update<br/>
            3. Select which OD flow types to modify<br/>
            4. Select which approval levels to update<br/>
            5. Assign new approvers for selected levels<br/>
            6. Preview changes before applying
          </AlertDescription>
        </Alert>

        {error && (
          <Alert variant="destructive">
            <AlertCircle className="h-4 w-4" />
            <AlertTitle>Error</AlertTitle>
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        )}

        {/* Department Selection */}
        <div className="bg-white p-6 rounded-lg shadow-sm border">
          <h3 className="text-lg font-semibold mb-4">Step 1: Select Department</h3>
          <Select value={selectedDepartment} onValueChange={setSelectedDepartment}>
            <SelectTrigger className="w-full">
              <SelectValue placeholder="Select a department" />
            </SelectTrigger>
            <SelectContent>
              {departments.map(dept => (
                <SelectItem key={dept._id} value={dept._id}>
                  {dept.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        {/* Employee Selection */}
        {selectedDepartment && (
          <div className="bg-white p-6 rounded-lg shadow-sm border">
            <div className="flex justify-between items-center mb-4">
              <h3 className="text-lg font-semibold">
                Step 2: Select Employees ({selectedEmployees.length} selected)
              </h3>
              <Button onClick={handleSelectAll} variant="outline" size="sm">
                {selectedEmployees.length === employees.length ? 'Deselect All' : 'Select All'}
              </Button>
            </div>

            {loading ? (
              <Skeleton className="h-32 w-full" />
            ) : (
              <div className="max-h-96 overflow-y-auto border rounded">
                <Table>
                  <TableHeader className="sticky top-0 bg-gray-50">
                    <TableRow>
                      <TableHead className="w-12">Select</TableHead>
                      <TableHead>Employee ID</TableHead>
                      <TableHead>Name</TableHead>
                      <TableHead>Designation</TableHead>
                      <TableHead>Current Flows</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {employees.map(emp => (
                      <TableRow key={emp._id}>
                        <TableCell>
                          <Checkbox
                            checked={selectedEmployees.includes(emp._id)}
                            onCheckedChange={() => handleEmployeeSelection(emp._id)}
                          />
                        </TableCell>
                        <TableCell>{emp.employeeId}</TableCell>
                        <TableCell>{emp.name}</TableCell>
                        <TableCell>{emp.designation}</TableCell>
                        <TableCell>
                          {emp.odApprovalFlows?.length > 0 
                            ? `${emp.odApprovalFlows.length} flow(s) configured`
                            : 'No flows set'}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            )}
          </div>
        )}

        {/* Flow Type Selection */}
        {selectedEmployees.length > 0 && (
          <div className="bg-white p-6 rounded-lg shadow-sm border">
            <div className="flex justify-between items-center mb-4">
              <h3 className="text-lg font-semibold">
                Step 3: Select OD Flow Types ({selectedFlowTypes.length} selected)
              </h3>
              <Button onClick={handleSelectAllFlows} variant="outline" size="sm">
                {selectedFlowTypes.length === flowKeys.length ? 'Deselect All' : 'Select All'}
              </Button>
            </div>

            <div className="grid grid-cols-2 md:grid-cols-3 gap-4">
              {flowKeys.map(flowKey => (
                <div key={flowKey} className="flex items-center space-x-2 p-3 border rounded hover:bg-gray-50">
                  <Checkbox
                    id={flowKey}
                    checked={selectedFlowTypes.includes(flowKey)}
                    onCheckedChange={() => handleFlowTypeToggle(flowKey)}
                  />
                  <label htmlFor={flowKey} className="text-sm font-medium cursor-pointer">
                    {getFlowTitle(flowKey)}
                  </label>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Level Selection */}
        {selectedFlowTypes.length > 0 && (
          <div className="bg-white p-6 rounded-lg shadow-sm border">
            <div className="flex justify-between items-center mb-4">
              <h3 className="text-lg font-semibold">
                Step 4: Select Approval Levels ({selectedLevels.length} selected)
              </h3>
              <Button onClick={handleSelectAllLevels} variant="outline" size="sm">
                {selectedLevels.length === 5 ? 'Deselect All' : 'Select All'}
              </Button>
            </div>

            <div className="grid grid-cols-5 gap-4">
              {[1, 2, 3, 4, 5].map(level => (
                <div key={level} className="flex items-center space-x-2 p-3 border rounded hover:bg-gray-50">
                  <Checkbox
                    id={`level${level}`}
                    checked={selectedLevels.includes(level)}
                    onCheckedChange={() => handleLevelToggle(level)}
                  />
                  <label htmlFor={`level${level}`} className="text-sm font-medium cursor-pointer">
                    Level {level}
                  </label>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Approver Assignment */}
        {selectedLevels.length > 0 && (
          <div className="bg-white p-6 rounded-lg shadow-sm border">
            <h3 className="text-lg font-semibold mb-4">Step 5: Assign Approvers</h3>
            <div className="space-y-4">
              {selectedLevels.map(level => (
                <div key={level} className="flex items-center gap-4">
                  <Label className="w-24 font-semibold">Level {level}</Label>
                  <Select
                    value={bulkFlowConfig[`level${level}`]}
                    onValueChange={(val) => handleBulkApproverChange(level, val)}
                  >
                    <SelectTrigger className="flex-1">
                      <SelectValue placeholder="Select approver" />
                    </SelectTrigger>
                    <SelectContent>
                      <div className="p-2">
                        <Input
                          type="text"
                          placeholder="Search..."
                          className="w-full mb-2"
                          onChange={(e) => setApproverSearch(prev => ({
                            ...prev,
                            [`level${level}`]: e.target.value
                          }))}
                          value={approverSearch[`level${level}`] || ''}
                        />
                      </div>
                      {availableApprovers
                        .filter(emp =>
                          (emp.name?.toLowerCase() || '').includes((approverSearch[`level${level}`] || '').toLowerCase()) ||
                          (emp.employeeId?.toLowerCase() || '').includes((approverSearch[`level${level}`] || '').toLowerCase())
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
            </div>
          </div>
        )}

        {/* Action Buttons */}
        {selectedLevels.length > 0 && (
          <div className="flex justify-end gap-4">
            <Button
              onClick={handleGeneratePreview}
              variant="outline"
              disabled={saving}
            >
              <Edit2 className="h-4 w-4 mr-2" />
              Generate Preview
            </Button>
          </div>
        )}

        {/* Preview Dialog */}
        <Dialog open={previewMode} onOpenChange={setPreviewMode}>
          <DialogContent className="max-w-6xl max-h-[90vh] overflow-y-auto">
            <DialogHeader>
              <DialogTitle>Preview Bulk Update</DialogTitle>
            </DialogHeader>

            <div className="space-y-4">
              <Alert>
                <CheckCircle2 className="h-4 w-4" />
                <AlertTitle>Summary</AlertTitle>
                <AlertDescription>
                  {previewData.length} employees will be updated<br/>
                  Flow Types: {selectedFlowTypes.map(getFlowTitle).join(', ')}<br/>
                  Levels: {selectedLevels.join(', ')}
                </AlertDescription>
              </Alert>

              {previewData.map((preview, idx) => (
                <div key={idx} className="border rounded p-4 bg-gray-50">
                  <h4 className="font-semibold mb-2">
                    {preview.employeeName} ({preview.employeeId})
                  </h4>
                  
                  <div className="space-y-2">
                    {preview.updatedFlows
                      .filter(flow => flow.isModified)
                      .map((flow, fIdx) => {
                        const flowKey = flow.subtype 
                          ? `${flow.odType}_${flow.subtype}` 
                          : flow.odType;
                        
                        return (
                          <div key={fIdx} className="bg-white p-3 rounded border-l-4 border-blue-500">
                            <p className="font-medium text-sm mb-2">{getFlowTitle(flowKey)}</p>
                            <div className="grid grid-cols-2 gap-2 text-xs">
                              {flow.approvalChain.map((chain, cIdx) => {
                                const approver = availableApprovers.find(a => a._id === chain.approver);
                                const isUpdated = selectedLevels.includes(chain.level);
                                
                                return (
                                  <div 
                                    key={cIdx} 
                                    className={`p-2 rounded ${isUpdated ? 'bg-green-100 border border-green-300' : 'bg-gray-100'}`}
                                  >
                                    <span className="font-medium">Level {chain.level}:</span>{' '}
                                    {approver?.name || 'Unknown'} ({approver?.employeeId || 'N/A'})
                                    {isUpdated && <span className="ml-2 text-green-600 font-bold">✓ Updated</span>}
                                  </div>
                                );
                              })}
                            </div>
                          </div>
                        );
                      })}
                  </div>
                </div>
              ))}

              <div className="flex justify-end gap-4 pt-4 border-t">
                <Button
                  variant="outline"
                  onClick={() => setPreviewMode(false)}
                  disabled={saving}
                >
                  Cancel
                </Button>
                <Button
                  onClick={handleApplyBulkUpdate}
                  disabled={saving}
                  className="bg-blue-800 text-white hover:bg-blue-900"
                >
                  {saving && <Loader2 className="h-4 w-4 animate-spin mr-2" />}
                  Apply Bulk Update
                </Button>
              </div>
            </div>
          </DialogContent>
        </Dialog>
      </div>
    </ContentLayout>
  );
}

export default BulkODFlowSetup;