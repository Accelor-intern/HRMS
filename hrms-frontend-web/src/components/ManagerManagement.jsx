import React, { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Button } from './ui/button';
import { Input } from './ui/input';
import { Card, CardContent, CardHeader, CardTitle } from './ui/card';
import { Badge } from './ui/badge';
import { 
  Search, UserCheck, UserX, UserCog, Shield, 
  Users, TrendingUp, ChevronDown, Eye, 
  AlertCircle, CheckCircle2, XCircle, Filter
} from 'lucide-react';
import api from '../services/api';
import ContentLayout from './ContentLayout';

function ManagerManagement() {
  const [employees, setEmployees] = useState([]);
  const [assignableList, setAssignableList] = useState([]);
  const [statistics, setStatistics] = useState(null);
  const [searchTerm, setSearchTerm] = useState('');
  const [filterType, setFilterType] = useState('all');
  const [loading, setLoading] = useState(true);
  const [actionLoading, setActionLoading] = useState(null);
  const [selectedEmployee, setSelectedEmployee] = useState(null);
  const [hierarchyView, setHierarchyView] = useState(null);
  const [showHierarchyModal, setShowHierarchyModal] = useState(false);

  useEffect(() => {
    fetchData();
  }, [filterType]);

  const fetchData = async () => {
    setLoading(true);
    try {
      const [empRes, assignableRes, statsRes] = await Promise.all([
        api.get('/employees/manager-management/all', { 
          params: { filter: filterType } 
        }),
        api.get('/employees/manager-management/assignable-list'),
        api.get('/employees/manager-management/statistics')
      ]);
      setEmployees(empRes.data);
      setAssignableList(assignableRes.data);
      setStatistics(statsRes.data);
    } catch (err) {
      console.error('Error fetching data:', err);
      alert('Failed to load data: ' + (err.response?.data?.message || err.message));
    } finally {
      setLoading(false);
    }
  };

  const toggleManagerStatus = async (employeeId, currentStatus) => {
    setActionLoading(employeeId);
    try {
      const employee = employees.find(e => e._id === employeeId);
      await api.patch(`/employees/manager-management/${employeeId}/toggle-manager`, {
        isManager: !currentStatus
      });
      
      alert(`Manager status ${!currentStatus ? 'granted to' : 'revoked from'} ${employee.name}`);
      fetchData();
    } catch (err) {
      console.error('Error toggling manager status:', err);
      alert(err.response?.data?.message || 'Failed to update manager status');
    } finally {
      setActionLoading(null);
    }
  };

  const assignManager = async (employeeId, managerId) => {
    setActionLoading(employeeId);
    try {
      const employee = employees.find(e => e._id === employeeId);
      const manager = assignableList.find(m => m.employeeId === managerId);
      
      await api.patch(`/employees/manager-management/${employeeId}/assign-manager`, {
        managerId: managerId || null
      });
      
      if (managerId) {
        alert(`${manager.name} assigned as manager to ${employee.name}`);
      } else {
        alert(`Manager assignment removed from ${employee.name}`);
      }
      fetchData();
    } catch (err) {
      console.error('Error assigning manager:', err);
      alert(err.response?.data?.message || 'Failed to assign manager');
    } finally {
      setActionLoading(null);
    }
  };

  const updateRole = async (employeeId, newRole) => {
    setActionLoading(employeeId);
    try {
      const employee = employees.find(e => e._id === employeeId);
      await api.patch(`/employees/manager-management/${employeeId}/update-role`, {
        loginType: newRole
      });
      
      alert(`Role updated to ${newRole} for ${employee.name}`);
      fetchData();
    } catch (err) {
      console.error('Error updating role:', err);
      alert(err.response?.data?.message || 'Failed to update role');
    } finally {
      setActionLoading(null);
    }
  };

  const viewHierarchy = async (employeeId) => {
    try {
      setActionLoading(employeeId);
      const response = await api.get(`/employees/manager-management/${employeeId}/hierarchy`);
      setHierarchyView(response.data);
      setShowHierarchyModal(true);
    } catch (err) {
      console.error('Error fetching hierarchy:', err);
      alert('Failed to load hierarchy');
    } finally {
      setActionLoading(null);
    }
  };

  const filteredEmployees = employees.filter(emp =>
    emp.name?.toLowerCase().includes(searchTerm.toLowerCase()) ||
    emp.employeeId?.toLowerCase().includes(searchTerm.toLowerCase()) ||
    emp.email?.toLowerCase().includes(searchTerm.toLowerCase())
  );

  if (loading) {
    return (
      <ContentLayout title="Manager Management">
        <div className="flex justify-center items-center h-64">
          <div className="text-center">
            <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-600 mx-auto mb-4"></div>
            <p className="text-gray-500">Loading manager data...</p>
          </div>
        </div>
      </ContentLayout>
    );
  }

  return (
    <ContentLayout title="Manager Management">
      <motion.div
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        className="space-y-6"
      >
        {/* Statistics Dashboard */}
        {statistics && (
          <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
            <Card>
              <CardContent className="pt-6">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-sm text-gray-500">Total Employees</p>
                    <p className="text-2xl font-bold">{statistics.totalEmployees}</p>
                  </div>
                  <Users className="h-8 w-8 text-blue-500" />
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardContent className="pt-6">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-sm text-gray-500">Total Managers</p>
                    <p className="text-2xl font-bold">{statistics.totalManagers}</p>
                  </div>
                  <UserCog className="h-8 w-8 text-green-500" />
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardContent className="pt-6">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-sm text-gray-500">With Managers</p>
                    <p className="text-2xl font-bold">{statistics.employeesWithManagers}</p>
                    <p className="text-xs text-gray-400">{statistics.percentageWithManagers}%</p>
                  </div>
                  <CheckCircle2 className="h-8 w-8 text-emerald-500" />
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardContent className="pt-6">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-sm text-gray-500">Manager-to-Manager</p>
                    <p className="text-2xl font-bold">{statistics.managerToManagerReports}</p>
                  </div>
                  <TrendingUp className="h-8 w-8 text-purple-500" />
                </div>
              </CardContent>
            </Card>
          </div>
        )}

        {/* Search and Filter Bar */}
        <Card>
          <CardContent className="pt-6">
            <div className="flex flex-col md:flex-row gap-4">
              <div className="relative flex-1">
                <Search className="absolute left-3 top-3 h-4 w-4 text-gray-400" />
                <Input
                  placeholder="Search by name, ID, or email..."
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  className="pl-10"
                />
              </div>
              
              <div className="flex items-center gap-2">
                <Filter className="h-4 w-4 text-gray-500" />
                <select
                  value={filterType}
                  onChange={(e) => setFilterType(e.target.value)}
                  className="border rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                >
                  <option value="all">All Employees</option>
                  <option value="managers">Managers Only</option>
                  <option value="non-managers">Non-Managers Only</option>
                  <option value="has-manager">With Manager Assigned</option>
                  <option value="no-manager">No Manager Assigned</option>
                </select>
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Employee List */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center justify-between">
              <span>Employees ({filteredEmployees.length})</span>
              <div className="text-sm font-normal text-gray-500">
                {filterType !== 'all' && `Filtered: ${filterType.replace('-', ' ')}`}
              </div>
            </CardTitle>
          </CardHeader>
          <CardContent>
            {filteredEmployees.length === 0 ? (
              <div className="text-center py-12">
                <AlertCircle className="h-12 w-12 text-gray-400 mx-auto mb-4" />
                <p className="text-gray-500">No employees found</p>
              </div>
            ) : (
              <div className="space-y-3">
                {filteredEmployees.map(emp => (
                  <motion.div
                    key={emp._id}
                    className="border rounded-lg p-4 hover:bg-gray-50 transition-colors"
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                  >
                    <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
                      {/* Employee Info */}
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <h3 className="font-semibold text-lg">{emp.name}</h3>
                          {emp.isManager && (
                            <Badge variant="default" className="bg-green-500">
                              Manager
                            </Badge>
                          )}
                          {emp.loginType !== 'Employee' && (
                            <Badge variant="secondary" className="bg-purple-100 text-purple-700">
                              {emp.loginType}
                            </Badge>
                          )}
                        </div>
                        
                        <div className="mt-1 text-sm text-gray-600 space-y-1">
                          <p>
                            <span className="font-medium">{emp.employeeId}</span> • {emp.designation || 'No designation'}
                          </p>
                          {emp.department && (
                            <p className="text-gray-500">
                              📍 {emp.department.name}
                            </p>
                          )}
                          {emp.managerDetails && (
                            <p className="text-blue-600 flex items-center gap-1">
                              <UserCog className="h-3 w-3" />
                              Reports to: {emp.managerDetails.name} ({emp.managerDetails.employeeId})
                              {emp.managerDetails.isManager && (
                                <Badge variant="outline" className="text-xs ml-1">Manager</Badge>
                              )}
                            </p>
                          )}
                        </div>
                      </div>

                      {/* Actions */}
                      <div className="flex flex-col gap-3 lg:items-end">
                        {/* Role Selector */}
                        <div className="flex items-center gap-2">
                          <label className="text-sm text-gray-600 whitespace-nowrap">Role:</label>
                          <select
                            className="border rounded px-3 py-1 text-sm min-w-[140px] focus:outline-none focus:ring-2 focus:ring-blue-500"
                            value={emp.loginType || 'Employee'}
                            onChange={(e) => updateRole(emp._id, e.target.value)}
                            disabled={actionLoading === emp._id}
                          >
                            <option value="Employee">Employee</option>
                            <option value="HOD">HOD</option>
                            <option value="CEO">CEO</option>
                            <option value="Admin">Admin</option>
                          </select>
                        </div>

                        {/* Manager Assignment */}
                        <div className="flex items-center gap-2">
                          <label className="text-sm text-gray-600 whitespace-nowrap">Manager:</label>
                          <select
                            className="border rounded px-3 py-1 text-sm min-w-[200px] focus:outline-none focus:ring-2 focus:ring-blue-500"
                            value={emp.managerId || ''}
                            onChange={(e) => assignManager(emp._id, e.target.value)}
                            disabled={actionLoading === emp._id}
                          >
                            <option value="">No Manager</option>
                            {assignableList
                              .filter(assignable => assignable.employeeId !== emp.employeeId)
                              .map(assignable => (
                                <option key={assignable.employeeId} value={assignable.employeeId}>
                                  {assignable.displayName}
                                </option>
                              ))}
                          </select>
                        </div>

                        {/* Action Buttons */}
                        <div className="flex gap-2">
                          <Button
                            variant={emp.isManager ? "destructive" : "default"}
                            size="sm"
                            onClick={() => toggleManagerStatus(emp._id, emp.isManager)}
                            disabled={actionLoading === emp._id}
                            className="flex-1"
                          >
                            {actionLoading === emp._id ? (
                              'Loading...'
                            ) : emp.isManager ? (
                              <>
                                <UserX className="h-4 w-4 mr-1" />
                                Revoke Manager
                              </>
                            ) : (
                              <>
                                <UserCheck className="h-4 w-4 mr-1" />
                                Make Manager
                              </>
                            )}
                          </Button>

                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => viewHierarchy(emp._id)}
                            disabled={actionLoading === emp._id}
                          >
                            <Eye className="h-4 w-4 mr-1" />
                            Hierarchy
                          </Button>
                        </div>
                      </div>
                    </div>
                  </motion.div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      </motion.div>

      {/* Hierarchy Modal */}
      <AnimatePresence>
        {showHierarchyModal && hierarchyView && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4"
            onClick={() => setShowHierarchyModal(false)}
          >
            <motion.div
              initial={{ scale: 0.9, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.9, opacity: 0 }}
              className="bg-white rounded-lg max-w-2xl w-full max-h-[90vh] overflow-y-auto"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="p-6">
                <div className="flex items-center justify-between mb-6">
                  <h2 className="text-2xl font-bold">Reporting Hierarchy</h2>
                  <button
                    onClick={() => setShowHierarchyModal(false)}
                    className="text-gray-400 hover:text-gray-600"
                  >
                    <XCircle className="h-6 w-6" />
                  </button>
                </div>

                {/* Current Employee */}
                <div className="bg-blue-50 border-2 border-blue-500 rounded-lg p-4 mb-6">
                  <div className="flex items-center gap-3">
                    <div className="bg-blue-500 text-white rounded-full p-2">
                      <Users className="h-5 w-5" />
                    </div>
                    <div>
                      <h3 className="font-semibold text-lg">{hierarchyView.employee.name}</h3>
                      <p className="text-sm text-gray-600">
                        {hierarchyView.employee.employeeId} • {hierarchyView.employee.designation}
                      </p>
                      <div className="flex gap-2 mt-1">
                        {hierarchyView.employee.isManager && (
                          <Badge variant="default" className="text-xs">Manager</Badge>
                        )}
                        {hierarchyView.employee.loginType !== 'Employee' && (
                          <Badge variant="secondary" className="text-xs">{hierarchyView.employee.loginType}</Badge>
                        )}
                      </div>
                    </div>
                  </div>
                </div>

                {/* Reports To */}
                {hierarchyView.reportsTo.length > 0 && (
                  <div className="mb-6">
                    <h3 className="font-semibold text-lg mb-3 flex items-center gap-2">
                      <TrendingUp className="h-5 w-5 text-purple-500" />
                      Reports To ({hierarchyView.totalLevelsAbove})
                    </h3>
                    <div className="space-y-2">
                      {hierarchyView.reportsTo.map((manager, index) => (
                        <div key={index} className="border-l-4 border-purple-500 pl-4 py-2">
                          <div className="flex items-center gap-2">
                            <span className="text-xs bg-purple-100 text-purple-700 px-2 py-1 rounded">
                              Level {manager.level}
                            </span>
                            <span className="font-medium">{manager.name}</span>
                            {manager.isManager && (
                              <Badge variant="outline" className="text-xs">Manager</Badge>
                            )}
                            {manager.loginType !== 'Employee' && (
                              <Badge variant="secondary" className="text-xs">{manager.loginType}</Badge>
                            )}
                          </div>
                          <p className="text-sm text-gray-600 mt-1">
                            {manager.employeeId} • {manager.designation} • {manager.department}
                          </p>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* Direct Reports */}
                {hierarchyView.directReports.length > 0 && (
                  <div>
                    <h3 className="font-semibold text-lg mb-3 flex items-center gap-2">
                      <Users className="h-5 w-5 text-green-500" />
                      Direct Reports ({hierarchyView.totalDirectReports})
                    </h3>
                    <div className="space-y-2">
                      {hierarchyView.directReports.map((report, index) => (
                        <div key={index} className="border-l-4 border-green-500 pl-4 py-2">
                          <div className="flex items-center gap-2">
                            <span className="font-medium">{report.name}</span>
                            {report.isManager && (
                              <Badge variant="default" className="text-xs bg-green-500">Manager</Badge>
                            )}
                            {report.loginType !== 'Employee' && (
                              <Badge variant="secondary" className="text-xs">{report.loginType}</Badge>
                            )}
                            {report.hasOwnReports && (
                              <Badge variant="outline" className="text-xs">Has Reports</Badge>
                            )}
                          </div>
                          <p className="text-sm text-gray-600 mt-1">
                            {report.employeeId} • {report.designation} • {report.department}
                          </p>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {hierarchyView.reportsTo.length === 0 && hierarchyView.directReports.length === 0 && (
                  <div className="text-center py-8 text-gray-500">
                    <AlertCircle className="h-12 w-12 mx-auto mb-2 text-gray-400" />
                    <p>No reporting relationships found</p>
                  </div>
                )}
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </ContentLayout>
  );
}

export default ManagerManagement;