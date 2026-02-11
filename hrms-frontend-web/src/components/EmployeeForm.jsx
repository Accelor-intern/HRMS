import React, { useState, useEffect } from 'react';
import { motion } from 'framer-motion';
import { useNavigate } from 'react-router-dom';
import { Button } from '../components/ui/button';
import { Input } from '../components/ui/input';
import { Label } from '../components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../components/ui/select';
import { Card, CardContent } from '../components/ui/card';
import api from '../services/api';
import ContentLayout from './ContentLayout';
import * as XLSX from 'xlsx';

const EXCEL_HEADERS = [
  'employeeId', 'userId', 'name', 'email', 'password', 'gender', 'designation', 'department', 'managerId'
];

// ✅ Helper to handle empty/null values in Select
const NONE_VALUE = '_none_';

function EmployeeForm() {
  const navigate = useNavigate();
  const [step, setStep] = useState(1);
  const [form, setForm] = useState({
    employeeId: '',
    userId: '',
    name: '',
    dateOfBirth: '',
    fatherName: '',
    motherName: '',
    mobileNumber: '',
    permanentAddress: '',
    currentAddress: '',
    email: '',
    password: '',
    aadharNumber: '',
    bloodGroup: '',
    gender: '',
    maritalStatus: '',
    spouseName: '',
    emergencyContactName: '',
    emergencyContactNumber: '',
    dateOfJoining: '',
    reportingManager: '',
    managerId: '',
    status: '',
    dateOfResigning: '',
    employeeType: '',
    probationPeriod: '',
    confirmationDate: '',
    referredBy: '',
    loginType: '',
    designation: '',
    location: '',
    department: '',
    panNumber: '',
    pfNumber: '',
    uanNumber: '',
    esiNumber: '',
    paymentType: '',
    bankName: '',
    bankBranch: '',
    accountNumber: '',
    ifscCode: '',
    serviceAgreement: '',
    ctc: '',
    basic: '',
    inHand: '',
  });
  
  const [files, setFiles] = useState({
    profilePicture: null,
    tenthTwelfthDocs: null,
    graduationDocs: null,
    postgraduationDocs: null,
    experienceCertificate: null,
    salarySlips: null,
    panCard: null,
    aadharCard: null,
    bankPassbook: null,
    medicalCertificate: null,
    backgroundVerification: null,
  });
  
  const [departments, setDepartments] = useState([]);
  const [reportingManagers, setReportingManagers] = useState([]);
  const [directManagers, setDirectManagers] = useState([]);
  const [errors, setErrors] = useState({});
  const [loading, setLoading] = useState(false);

  const [excelFile, setExcelFile] = useState(null);
  const [excelUploadResult, setExcelUploadResult] = useState(null);
  const [excelUploading, setExcelUploading] = useState(false);

  useEffect(() => {
    const fetchData = async () => {
      try {
        const [deptRes, allEmployeesRes] = await Promise.all([
          api.get('/departments'),
          api.get('/employees'),
        ]);
        
        setDepartments(deptRes.data.filter(d => d._id && d._id.trim() !== ''));
        
        const reportingMgrs = allEmployeesRes.data.filter(emp => 
          ['HOD', 'Admin', 'CEO'].includes(emp.loginType) && emp._id && emp._id.trim() !== ''
        );
        setReportingManagers(reportingMgrs);
        
        // For direct managers - employees with isManager: true or specific roles
        try {
          const managersRes = await api.get('/employees/managers-list');
          setDirectManagers(managersRes.data.filter(m => m._id && m.employeeId));
        } catch (err) {
          // Fallback: use all employees as potential managers
          setDirectManagers(allEmployeesRes.data.filter(m => m._id && m.employeeId));
        }
        
      } catch (err) {
        console.error('Error fetching data:', err);
        setErrors({ fetch: 'Failed to load departments or managers' });
      }
    };
    fetchData();
  }, []);

  const handleDownloadTemplate = () => {
    const ws = XLSX.utils.aoa_to_sheet([EXCEL_HEADERS]);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Employees");
    XLSX.writeFile(wb, "employee_upload_template.xlsx");
  };

  const handleExcelUpload = async () => {
    if (!excelFile) {
      setErrors({ excel: 'Please select an Excel file' });
      return;
    }
    setExcelUploading(true);
    setExcelUploadResult(null);
    const formData = new FormData();
    formData.append('excel', excelFile);

    try {
      const response = await api.post('/employees/upload-excel', formData, {
        headers: { 'Content-Type': 'multipart/form-data' }
      });
      setExcelUploadResult(response.data);
      if (response.data.success && response.data.success.length > 0) {
        alert(`${response.data.success.length} employees created successfully`);
      }
    } catch (err) {
      setExcelUploadResult({ errors: [{ error: err.response?.data?.message || 'Upload failed' }] });
    } finally {
      setExcelUploading(false);
    }
  };

  const handleChange = (e) => {
    const { name, value } = e.target;
    setForm({ ...form, [name]: value });
    setErrors({ ...errors, [name]: '' });

    if (name === 'dateOfJoining' || name === 'probationPeriod') {
      const dateOfJoining = name === 'dateOfJoining' ? value : form.dateOfJoining;
      const probationPeriod = name === 'probationPeriod' ? value : form.probationPeriod;
      if (dateOfJoining && probationPeriod) {
        const joiningDate = new Date(dateOfJoining);
        const confirmationDate = new Date(joiningDate.setMonth(joiningDate.getMonth() + parseInt(probationPeriod)));
        setForm(prev => ({ ...prev, confirmationDate: confirmationDate.toISOString().split('T')[0] }));
      }
    }
  };

  // ✅ FIXED: Handle select change with NONE_VALUE conversion
  const handleSelectChange = (name, value) => {
    // Convert NONE_VALUE back to empty string for storage
    const actualValue = value === NONE_VALUE ? '' : value;
    
    setForm({ ...form, [name]: actualValue });
    setErrors({ ...errors, [name]: '' });

    if (name === 'status' && actualValue !== 'Working') {
      setForm(prev => ({ 
        ...prev, 
        [name]: actualValue,
        employeeType: '', 
        probationPeriod: '', 
        confirmationDate: '', 
        serviceAgreement: '' 
      }));
    } else if (name === 'employeeType' && actualValue !== 'Probation') {
      setForm(prev => ({ 
        ...prev, 
        [name]: actualValue,
        probationPeriod: '', 
        confirmationDate: '' 
      }));
      if (actualValue !== 'OJT') {
        setForm(prev => ({ ...prev, serviceAgreement: '' }));
      }
    } else if (name === 'paymentType' && actualValue !== 'Bank Transfer') {
      setForm(prev => ({ 
        ...prev, 
        [name]: actualValue,
        bankName: '', 
        bankBranch: '', 
        accountNumber: '', 
        ifscCode: '' 
      }));
    }
  };

  // ✅ Helper to get Select value (converts empty string to NONE_VALUE for display)
  const getSelectValue = (value, allowNone = false) => {
    if (allowNone && (!value || value === '')) {
      return NONE_VALUE;
    }
    return value || '';
  };

  const handleFileChange = (e) => {
    const { name, files: fileList } = e.target;
    setFiles({ ...files, [name]: fileList[0] });
    setErrors({ ...errors, [name]: '' });
  };

  const validateStep = () => {
    const newErrors = {};
    if (step === 1) {
      const requiredFields = [
        'employeeId', 'userId', 'name', 'dateOfBirth', 'fatherName', 'motherName',
        'mobileNumber', 'permanentAddress', 'currentAddress', 'email', 'password', 
        'aadharNumber', 'bloodGroup', 'gender', 'maritalStatus', 'emergencyContactName', 
        'emergencyContactNumber', 'dateOfJoining', 'reportingManager', 'status', 
        'loginType'
      ];
      requiredFields.forEach(field => {
        if (!form[field] || form[field].trim() === '') {
          newErrors[field] = `${field.replace(/([A-Z])/g, ' $1').trim()} is required`;
        }
      });
      if (form.maritalStatus === 'Married' && (!form.spouseName || form.spouseName.trim() === '')) {
        newErrors.spouseName = 'Spouse Name is required';
      }
      if (form.status === 'Resigned' && (!form.dateOfResigning || form.dateOfResigning.trim() === '')) {
        newErrors.dateOfResigning = 'Date of Resigning is required';
      }
      if (form.status === 'Working' && (!form.employeeType || form.employeeType.trim() === '')) {
        newErrors.employeeType = 'Employee Type is required';
      }
      if (form.status === 'Working' && form.employeeType === 'Probation' && (!form.probationPeriod || !form.confirmationDate)) {
        newErrors.probationPeriod = 'Probation Period is required';
        newErrors.confirmationDate = 'Confirmation Date is required';
      }
      if (form.status === 'Working' && form.employeeType === 'OJT' && (!form.serviceAgreement || form.serviceAgreement.trim() === '')) {
        newErrors.serviceAgreement = 'Service Agreement is required';
      }
    if (!form.email || form.email.trim() === '') {
  newErrors.email = 'Username is required';
} else if (form.email.trim().length < 4) {
  newErrors.email = 'Username must be at least 4 characters';
} else if (form.email.trim().length > 30) {
  newErrors.email = 'Username cannot exceed 30 characters';
} 
      if (form.password && form.password.length < 6) {
        newErrors.password = 'Password must be at least 6 characters';
      }
      if (form.aadharNumber && !/^\d{12}$/.test(form.aadharNumber)) {
        newErrors.aadharNumber = 'Aadhar Number must be exactly 12 digits';
      }
      if (form.mobileNumber && !/^\d{10}$/.test(form.mobileNumber)) {
        newErrors.mobileNumber = 'Mobile Number must be exactly 10 digits';
      }
    } else if (step === 2) {
      const requiredFields = ['designation', 'location', 'department'];
      requiredFields.forEach(field => {
        if (!form[field] || form[field].trim() === '') {
          newErrors[field] = `${field.replace(/([A-Z])/g, ' $1').trim()} is required`;
        }
      });
    } else if (step === 3) {
      if (!form.panNumber || form.panNumber.trim() === '') {
        newErrors.panNumber = 'PAN Number is required';
      } else if (!/^[A-Z0-9]{10}$/.test(form.panNumber)) {
        newErrors.panNumber = 'PAN Number must be 10 alphanumeric characters';
      }
      if (form.pfNumber && !/^\d{18}$/.test(form.pfNumber)) {
        newErrors.pfNumber = 'PF Number must be 18 digits';
      }
      if (form.uanNumber && !/^\d{12}$/.test(form.uanNumber)) {
        newErrors.uanNumber = 'UAN Number must be 12 digits';
      }
      if (form.esiNumber && !/^\d{12}$/.test(form.esiNumber)) {
        newErrors.esiNumber = 'ESI Number must be 12 digits';
      }
    } else if (step === 4) {
      if (files.profilePicture) {
        if (files.profilePicture.type !== 'image/jpeg') {
          newErrors.profilePicture = 'Profile Picture must be a JPEG image';
        }
        if (files.profilePicture.size > 5 * 1024 * 1024) {
          newErrors.profilePicture = 'Profile Picture must be less than 5MB';
        }
      }
    } else if (step === 5) {
      if (!form.paymentType) {
        newErrors.paymentType = 'Payment Type is required';
      }
      if (form.paymentType === 'Bank Transfer') {
        const bankFields = ['bankName', 'bankBranch', 'accountNumber', 'ifscCode'];
        bankFields.forEach(field => {
          if (!form[field] || form[field].trim() === '') {
            newErrors[field] = `${field.replace(/([A-Z])/g, ' $1').trim()} is required`;
          }
        });
      }
      const salaryFields = ['ctc', 'basic', 'inHand'];
      salaryFields.forEach(field => {
        if (!form[field] || form[field].trim() === '') {
          newErrors[field] = `${field.replace(/([A-Z])/g, ' $1').trim()} is required`;
        } else if (isNaN(form[field]) || Number(form[field]) < 0) {
          newErrors[field] = `${field.replace(/([A-Z])/g, ' $1').trim()} must be a valid number`;
        }
      });
    }
    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  };

  const handleNext = () => {
    if (validateStep()) {
      setStep(step + 1);
    }
  };

  const handlePrevious = () => {
    setStep(step - 1);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!validateStep()) return;
    setLoading(true);

    const formData = new FormData();
    Object.keys(form).forEach(key => {
      if (form[key]) formData.append(key, form[key]);
    });
    Object.keys(files).forEach(key => {
      if (files[key]) formData.append(key, files[key]);
    });

    try {
      const response = await api.post('/employees', formData, {
        headers: { 'Content-Type': 'multipart/form-data' }
      });
      if (response.status === 201) {
        alert('Employee created successfully');
        navigate('/admin/employees');
      }
    } catch (error) {
      console.error('Error creating employee:', error.response?.data || error.message);
      setErrors({ submit: error.response?.data?.message || 'Creation failed. Please try again.' });
    } finally {
      setLoading(false);
    }
  };

  const renderStep = () => {
    switch (step) {
      case 1:
        return (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {[
              { id: 'employeeId', label: 'Employee No.', type: 'text' },
              { id: 'userId', label: 'User ID', type: 'text' },
              { id: 'name', label: 'Name', type: 'text' },
              { id: 'dateOfBirth', label: 'Date of Birth', type: 'date' },
              { id: 'fatherName', label: 'Father Name', type: 'text' },
              { id: 'motherName', label: 'Mother Name', type: 'text' },
              { id: 'mobileNumber', label: 'Mobile Number', type: 'tel', pattern: '[0-9]{10}' },
              { id: 'aadharNumber', label: 'Aadhar Number', type: 'text', pattern: '[0-9]{12}' },
              { id: 'permanentAddress', label: 'Permanent Address', type: 'text' },
              { id: 'currentAddress', label: 'Current Address', type: 'text' },
            { 
  id: 'email', 
  label: 'Username', 
  type: 'text',
  placeholder: 'Enter username (e.g. john123, emp456)',
  // no pattern or email-specific stuff
},
              { id: 'password', label: 'Password', type: 'password', minLength: 6 },
            ].map((field, index) => (
              <motion.div
                key={field.id}
                initial={{ opacity: 0, x: -20 }}
                animate={{ opacity: 1, x: 0 }}
                transition={{ duration: 0.4, delay: index * 0.05 }}
              >
                <Label htmlFor={field.id}>{field.label}</Label>
                <Input
                  id={field.id}
                  name={field.id}
                  type={field.type}
                  value={form[field.id]}
                  onChange={handleChange}
                  className={errors[field.id] ? 'border-red-500' : ''}
                  placeholder={`Enter ${field.label.toLowerCase()}`}
                  minLength={field.minLength}
                  pattern={field.pattern}
                  required
                />
                {errors[field.id] && <p className="mt-1 text-sm text-red-500">{errors[field.id]}</p>}
              </motion.div>
            ))}
            
            {/* Blood Group */}
            <motion.div initial={{ opacity: 0, x: -20 }} animate={{ opacity: 1, x: 0 }} transition={{ duration: 0.4, delay: 0.60 }}>
              <Label htmlFor="bloodGroup">Blood Group</Label>
              <Select 
                name="bloodGroup" 
                value={form.bloodGroup || undefined} 
                onValueChange={(value) => handleSelectChange('bloodGroup', value)}
              >
                <SelectTrigger className={errors.bloodGroup ? 'border-red-500' : ''}>
                  <SelectValue placeholder="Select blood group" />
                </SelectTrigger>
                <SelectContent>
                  {['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'].map(bg => (
                    <SelectItem key={bg} value={bg}>{bg}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {errors.bloodGroup && <p className="mt-1 text-sm text-red-500">{errors.bloodGroup}</p>}
            </motion.div>
            
            {/* Gender */}
            <motion.div initial={{ opacity: 0, x: -20 }} animate={{ opacity: 1, x: 0 }} transition={{ duration: 0.4, delay: 0.65 }}>
              <Label htmlFor="gender">Gender</Label>
              <Select 
                name="gender" 
                value={form.gender || undefined} 
                onValueChange={(value) => handleSelectChange('gender', value)}
              >
                <SelectTrigger className={errors.gender ? 'border-red-500' : ''}>
                  <SelectValue placeholder="Select gender" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="Male">Male</SelectItem>
                  <SelectItem value="Female">Female</SelectItem>
                  <SelectItem value="Other">Other</SelectItem>
                </SelectContent>
              </Select>
              {errors.gender && <p className="mt-1 text-sm text-red-500">{errors.gender}</p>}
            </motion.div>
            
            {/* Marital Status */}
            <motion.div initial={{ opacity: 0, x: -20 }} animate={{ opacity: 1, x: 0 }} transition={{ duration: 0.4, delay: 0.70 }}>
              <Label htmlFor="maritalStatus">Marital Status</Label>
              <Select 
                name="maritalStatus" 
                value={form.maritalStatus || undefined} 
                onValueChange={(value) => handleSelectChange('maritalStatus', value)}
              >
                <SelectTrigger className={errors.maritalStatus ? 'border-red-500' : ''}>
                  <SelectValue placeholder="Select marital status" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="Single">Single</SelectItem>
                  <SelectItem value="Married">Married</SelectItem>
                </SelectContent>
              </Select>
              {errors.maritalStatus && <p className="mt-1 text-sm text-red-500">{errors.maritalStatus}</p>}
            </motion.div>
            
            {form.maritalStatus === 'Married' && (
              <motion.div initial={{ opacity: 0, x: -20 }} animate={{ opacity: 1, x: 0 }} transition={{ duration: 0.4, delay: 0.75 }}>
                <Label htmlFor="spouseName">Spouse Name</Label>
                <Input
                  id="spouseName"
                  name="spouseName"
                  type="text"
                  value={form.spouseName}
                  onChange={handleChange}
                  className={errors.spouseName ? 'border-red-500' : ''}
                  placeholder="Enter spouse name"
                  required
                />
                {errors.spouseName && <p className="mt-1 text-sm text-red-500">{errors.spouseName}</p>}
              </motion.div>
            )}
            
            <motion.div initial={{ opacity: 0, x: -20 }} animate={{ opacity: 1, x: 0 }} transition={{ duration: 0.4, delay: 0.80 }}>
              <Label htmlFor="emergencyContactName">Emergency Contact Name</Label>
              <Input
                id="emergencyContactName"
                name="emergencyContactName"
                type="text"
                value={form.emergencyContactName}
                onChange={handleChange}
                className={errors.emergencyContactName ? 'border-red-500' : ''}
                placeholder="Enter emergency contact name"
                required
              />
              {errors.emergencyContactName && <p className="mt-1 text-sm text-red-500">{errors.emergencyContactName}</p>}
            </motion.div>
            
            <motion.div initial={{ opacity: 0, x: -20 }} animate={{ opacity: 1, x: 0 }} transition={{ duration: 0.4, delay: 0.85 }}>
              <Label htmlFor="emergencyContactNumber">Emergency Contact Number</Label>
              <Input
                id="emergencyContactNumber"
                name="emergencyContactNumber"
                type="tel"
                value={form.emergencyContactNumber}
                onChange={handleChange}
                className={errors.emergencyContactNumber ? 'border-red-500' : ''}
                placeholder="Enter emergency contact number"
                required
              />
              {errors.emergencyContactNumber && <p className="mt-1 text-sm text-red-500">{errors.emergencyContactNumber}</p>}
            </motion.div>
            
            <motion.div initial={{ opacity: 0, x: -20 }} animate={{ opacity: 1, x: 0 }} transition={{ duration: 0.4, delay: 0.90 }}>
              <Label htmlFor="dateOfJoining">Date of Joining</Label>
              <Input
                id="dateOfJoining"
                name="dateOfJoining"
                type="date"
                value={form.dateOfJoining}
                onChange={handleChange}
                className={errors.dateOfJoining ? 'border-red-500' : ''}
                required
              />
              {errors.dateOfJoining && <p className="mt-1 text-sm text-red-500">{errors.dateOfJoining}</p>}
            </motion.div>
            
            {/* Reporting Manager */}
            <motion.div initial={{ opacity: 0, x: -20 }} animate={{ opacity: 1, x: 0 }} transition={{ duration: 0.4, delay: 0.95 }}>
              <Label htmlFor="reportingManager">Reporting Manager (HOD/Admin/CEO)</Label>
              <Select 
                name="reportingManager" 
                value={form.reportingManager || undefined} 
                onValueChange={(value) => handleSelectChange('reportingManager', value)}
              >
                <SelectTrigger className={errors.reportingManager ? 'border-red-500' : ''}>
                  <SelectValue placeholder="Select reporting manager" />
                </SelectTrigger>
                <SelectContent>
                  {reportingManagers.map(m => (
                    <SelectItem key={m._id} value={m._id}>
                      {m.name} - {m.loginType}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {errors.reportingManager && <p className="mt-1 text-sm text-red-500">{errors.reportingManager}</p>}
            </motion.div>

            {/* ✅ FIXED: Direct Manager Selection with proper none handling */}
            <motion.div initial={{ opacity: 0, x: -20 }} animate={{ opacity: 1, x: 0 }} transition={{ duration: 0.4, delay: 0.97 }}>
              <Label htmlFor="managerId">Direct Manager (Optional)</Label>
              <Select 
                name="managerId" 
                value={form.managerId || NONE_VALUE} 
                onValueChange={(value) => handleSelectChange('managerId', value)}
              >
                <SelectTrigger className={errors.managerId ? 'border-red-500' : ''}>
                  <SelectValue placeholder="Select direct manager (optional)" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={NONE_VALUE}>None (No Manager)</SelectItem>
                  {directManagers.map(mgr => (
                    <SelectItem key={mgr._id} value={mgr.employeeId}>
                      {mgr.name} ({mgr.employeeId}) - {mgr.designation || 'N/A'}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {errors.managerId && <p className="mt-1 text-sm text-red-500">{errors.managerId}</p>}
              <p className="mt-1 text-xs text-gray-500">
                Assign a direct manager who will oversee this employee's daily work
              </p>
            </motion.div>

            {/* Show selected manager info */}
            {form.managerId && form.managerId !== '' && (
              <motion.div 
                initial={{ opacity: 0, y: -10 }} 
                animate={{ opacity: 1, y: 0 }}
                className="md:col-span-2 p-3 bg-blue-50 border border-blue-200 rounded-md"
              >
                {(() => {
                  const selectedManager = directManagers.find(m => m.employeeId === form.managerId);
                  if (!selectedManager) return null;
                  
                  return (
                    <div className="text-sm">
                      <p className="font-semibold text-blue-900 mb-1">Selected Direct Manager:</p>
                      <div className="flex items-center gap-4">
                        <div>
                          <p className="text-blue-700 font-medium">
                            {selectedManager.name} ({selectedManager.employeeId})
                          </p>
                          <p className="text-blue-600">
                            {selectedManager.designation || 'N/A'} • {selectedManager.department?.name || 'No Dept'}
                          </p>
                        </div>
                      </div>
                    </div>
                  );
                })()}
              </motion.div>
            )}
            
            {/* Status */}
            <motion.div initial={{ opacity: 0, x: -20 }} animate={{ opacity: 1, x: 0 }} transition={{ duration: 0.4, delay: 1.00 }}>
              <Label htmlFor="status">Status</Label>
              <Select 
                name="status" 
                value={form.status || undefined} 
                onValueChange={(value) => handleSelectChange('status', value)}
              >
                <SelectTrigger className={errors.status ? 'border-red-500' : ''}>
                  <SelectValue placeholder="Select status" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="Working">Working</SelectItem>
                  <SelectItem value="Resigned">Resigned</SelectItem>
                </SelectContent>
              </Select>
              {errors.status && <p className="mt-1 text-sm text-red-500">{errors.status}</p>}
            </motion.div>
            
            {form.status === 'Resigned' && (
              <motion.div initial={{ opacity: 0, x: -20 }} animate={{ opacity: 1, x: 0 }} transition={{ duration: 0.4, delay: 1.05 }}>
                <Label htmlFor="dateOfResigning">Date of Resigning</Label>
                <Input
                  id="dateOfResigning"
                  name="dateOfResigning"
                  type="date"
                  value={form.dateOfResigning}
                  onChange={handleChange}
                  className={errors.dateOfResigning ? 'border-red-500' : ''}
                  required
                />
                {errors.dateOfResigning && <p className="mt-1 text-sm text-red-500">{errors.dateOfResigning}</p>}
              </motion.div>
            )}
            
            {form.status === 'Working' && (
              <motion.div initial={{ opacity: 0, x: -20 }} animate={{ opacity: 1, x: 0 }} transition={{ duration: 0.4, delay: 1.10 }}>
                <Label htmlFor="employeeType">Employee Type</Label>
                <Select 
                  name="employeeType" 
                  value={form.employeeType || undefined} 
                  onValueChange={(value) => handleSelectChange('employeeType', value)}
                >
                  <SelectTrigger className={errors.employeeType ? 'border-red-500' : ''}>
                    <SelectValue placeholder="Select employee type" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="Intern">Intern</SelectItem>
                    <SelectItem value="Confirmed">Confirmed</SelectItem>
                    <SelectItem value="Probation">Probation</SelectItem>
                    <SelectItem value="Contractual">Contractual</SelectItem>
                    <SelectItem value="Apprentice">Apprentice</SelectItem>
                    <SelectItem value="OJT">OJT</SelectItem>
                    <SelectItem value="Notice Period">Notice Period</SelectItem>
                  </SelectContent>
                </Select>
                {errors.employeeType && <p className="mt-1 text-sm text-red-500">{errors.employeeType}</p>}
              </motion.div>
            )}
            
            {form.status === 'Working' && form.employeeType === 'Probation' && (
              <>
                <motion.div initial={{ opacity: 0, x: -20 }} animate={{ opacity: 1, x: 0 }} transition={{ duration: 0.4, delay: 1.15 }}>
                  <Label htmlFor="probationPeriod">Probation Period (Months)</Label>
                  <Input
                    id="probationPeriod"
                    name="probationPeriod"
                    type="number"
                    value={form.probationPeriod}
                    onChange={handleChange}
                    className={errors.probationPeriod ? 'border-red-500' : ''}
                    placeholder="Enter probation period"
                    required
                  />
                  {errors.probationPeriod && <p className="mt-1 text-sm text-red-500">{errors.probationPeriod}</p>}
                </motion.div>
                <motion.div initial={{ opacity: 0, x: -20 }} animate={{ opacity: 1, x: 0 }} transition={{ duration: 0.4, delay: 1.20 }}>
                  <Label htmlFor="confirmationDate">Confirmation Date</Label>
                  <Input
                    id="confirmationDate"
                    name="confirmationDate"
                    type="date"
                    value={form.confirmationDate}
                    onChange={handleChange}
                    className={errors.confirmationDate ? 'border-red-500' : ''}
                    required
                  />
                  {errors.confirmationDate && <p className="mt-1 text-sm text-red-500">{errors.confirmationDate}</p>}
                </motion.div>
              </>
            )}
            
            {form.status === 'Working' && form.employeeType === 'OJT' && (
              <motion.div initial={{ opacity: 0, x: -20 }} animate={{ opacity: 1, x: 0 }} transition={{ duration: 0.4, delay: 1.25 }}>
                <Label htmlFor="serviceAgreement">Service Agreement (Months)</Label>
                <Input
                  id="serviceAgreement"
                  name="serviceAgreement"
                  type="number"
                  value={form.serviceAgreement}
                  onChange={handleChange}
                  className={errors.serviceAgreement ? 'border-red-500' : ''}
                  placeholder="Enter service agreement period"
                  required
                />
                {errors.serviceAgreement && <p className="mt-1 text-sm text-red-500">{errors.serviceAgreement}</p>}
              </motion.div>
            )}
            
            <motion.div initial={{ opacity: 0, x: -20 }} animate={{ opacity: 1, x: 0 }} transition={{ duration: 0.4, delay: 1.30 }}>
              <Label htmlFor="referredBy">Referred By</Label>
              <Input
                id="referredBy"
                name="referredBy"
                type="text"
                value={form.referredBy}
                onChange={handleChange}
                className={errors.referredBy ? 'border-red-500' : ''}
                placeholder="Enter referred by"
              />
              {errors.referredBy && <p className="mt-1 text-sm text-red-500">{errors.referredBy}</p>}
            </motion.div>
            
            {/* Login Type */}
            <motion.div initial={{ opacity: 0, x: -20 }} animate={{ opacity: 1, x: 0 }} transition={{ duration: 0.4, delay: 1.35 }}>
              <Label htmlFor="loginType">Login Type</Label>
              <Select 
                name="loginType" 
                value={form.loginType || undefined} 
                onValueChange={(value) => handleSelectChange('loginType', value)}
              >
                <SelectTrigger className={errors.loginType ? 'border-red-500' : ''}>
                  <SelectValue placeholder="Select login type" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="Employee">Employee</SelectItem>
                  <SelectItem value="HOD">HOD</SelectItem>
                  <SelectItem value="Admin">Admin</SelectItem>
                  <SelectItem value="CEO">CEO</SelectItem>
                </SelectContent>
              </Select>
              {errors.loginType && <p className="mt-1 text-sm text-red-500">{errors.loginType}</p>}
            </motion.div>
          </div>
        );
        
      case 2:
        return (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {[
              { id: 'designation', label: 'Designation', type: 'text' },
              { id: 'location', label: 'Location', type: 'text' },
            ].map((field, index) => (
              <motion.div
                key={field.id}
                initial={{ opacity: 0, x: -20 }}
                animate={{ opacity: 1, x: 0 }}
                transition={{ duration: 0.4, delay: index * 0.05 }}
              >
                <Label htmlFor={field.id}>{field.label}</Label>
                <Input
                  id={field.id}
                  name={field.id}
                  type={field.type}
                  value={form[field.id]}
                  onChange={handleChange}
                  className={errors[field.id] ? 'border-red-500' : ''}
                  placeholder={`Enter ${field.label.toLowerCase()}`}
                  required
                />
                {errors[field.id] && <p className="mt-1 text-sm text-red-500">{errors[field.id]}</p>}
              </motion.div>
            ))}
            <motion.div initial={{ opacity: 0, x: -20 }} animate={{ opacity: 1, x: 0 }} transition={{ duration: 0.4, delay: 0.10 }}>
              <Label htmlFor="department">Department</Label>
              <Select 
                name="department" 
                value={form.department || undefined} 
                onValueChange={(value) => handleSelectChange('department', value)}
              >
                <SelectTrigger className={errors.department ? 'border-red-500' : ''}>
                  <SelectValue placeholder="Select department" />
                </SelectTrigger>
                <SelectContent>
                  {departments.map(d => (
                    <SelectItem key={d._id} value={d._id}>{d.name}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {errors.department && <p className="mt-1 text-sm text-red-500">{errors.department}</p>}
            </motion.div>
          </div>
        );
        
      case 3:
        return (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {[
              { id: 'panNumber', label: 'PAN Number', type: 'text', pattern: '[A-Z0-9]{10}' },
              { id: 'pfNumber', label: 'PF Number (Optional)', type: 'text', pattern: '[0-9]{18}' },
              { id: 'uanNumber', label: 'UAN Number (Optional)', type: 'text', pattern: '[0-9]{12}' },
              { id: 'esiNumber', label: 'ESI Number (Optional)', type: 'text', pattern: '[0-9]{12}' },
            ].map((field, index) => (
              <motion.div
                key={field.id}
                initial={{ opacity: 0, x: -20 }}
                animate={{ opacity: 1, x: 0 }}
                transition={{ duration: 0.4, delay: index * 0.05 }}
              >
                <Label htmlFor={field.id}>{field.label}</Label>
                <Input
                  id={field.id}
                  name={field.id}
                  type={field.type}
                  value={form[field.id]}
                  onChange={handleChange}
                  className={errors[field.id] ? 'border-red-500' : ''}
                  placeholder={`Enter ${field.label.toLowerCase()}`}
                  pattern={field.pattern}
                  required={field.id === 'panNumber'}
                />
                {errors[field.id] && <p className="mt-1 text-sm text-red-500">{errors[field.id]}</p>}
              </motion.div>
            ))}
          </div>
        );
        
      case 4:
        return (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {[
              { id: 'tenthTwelfthDocs', label: '10th & 12th Certificates', maxSize: '5MB' },
              { id: 'graduationDocs', label: 'Graduation Certificates', maxSize: '5MB' },
              { id: 'postgraduationDocs', label: 'Postgraduation/PhD Certificates (Optional)', maxSize: '5MB' },
              { id: 'experienceCertificate', label: 'Experience Certificate (Optional)', maxSize: '5MB' },
              { id: 'salarySlips', label: 'Last 3 Months Salary Slips', maxSize: '1MB' },
              { id: 'panCard', label: 'PAN Card', maxSize: '1MB' },
              { id: 'aadharCard', label: 'Aadhar Card', maxSize: '1MB' },
              { id: 'bankPassbook', label: 'Bank Passbook/Cancelled Cheque', maxSize: '1MB' },
              { id: 'medicalCertificate', label: 'Medical Fitness Certificate', maxSize: '2MB' },
              { id: 'backgroundVerification', label: 'Background Verification', maxSize: '2MB' },
            ].map((field, index) => (
              <motion.div
                key={field.id}
                initial={{ opacity: 0, x: -20 }}
                animate={{ opacity: 1, x: 0 }}
                transition={{ duration: 0.4, delay: index * 0.05 }}
              >
                <Label htmlFor={field.id}>{field.label}</Label>
                <Input
                  id={field.id}
                  name={field.id}
                  type="file"
                  accept="application/pdf"
                  onChange={handleFileChange}
                  className={errors[field.id] ? 'border-red-500' : ''}
                />
                {errors[field.id] && <p className="mt-1 text-sm text-red-500">{errors[field.id]}</p>}
              </motion.div>
            ))}
            <motion.div initial={{ opacity: 0, x: -20 }} animate={{ opacity: 1, x: 0 }} transition={{ duration: 0.4, delay: 0.50 }}>
              <Label htmlFor="profilePicture">Profile Picture</Label>
              <Input
                id="profilePicture"
                name="profilePicture"
                type="file"
                accept="image/jpeg"
                onChange={handleFileChange}
                className={errors.profilePicture ? 'border-red-500' : ''}
              />
              {errors.profilePicture && <p className="mt-1 text-sm text-red-500">{errors.profilePicture}</p>}
            </motion.div>
          </div>
        );
        
      case 5:
        return (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <motion.div initial={{ opacity: 0, x: -20 }} animate={{ opacity: 1, x: 0 }} transition={{ duration: 0.4, delay: 0.05 }}>
              <Label htmlFor="paymentType">Payment Type</Label>
              <Select 
                name="paymentType" 
                value={form.paymentType || undefined} 
                onValueChange={(value) => handleSelectChange('paymentType', value)}
              >
                <SelectTrigger className={errors.paymentType ? 'border-red-500' : ''}>
                  <SelectValue placeholder="Select payment type" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="Cash">Cash</SelectItem>
                  <SelectItem value="Bank Transfer">Bank Transfer</SelectItem>
                </SelectContent>
              </Select>
              {errors.paymentType && <p className="mt-1 text-sm text-red-500">{errors.paymentType}</p>}
            </motion.div>
            {form.paymentType === 'Bank Transfer' && (
              <>
                {[
                  { id: 'bankName', label: 'Bank Name', type: 'text' },
                  { id: 'bankBranch', label: 'Bank Branch', type: 'text' },
                  { id: 'accountNumber', label: 'Account Number', type: 'text' },
                  { id: 'ifscCode', label: 'IFSC Code', type: 'text' },
                ].map((field, index) => (
                  <motion.div
                    key={field.id}
                    initial={{ opacity: 0, x: -20 }}
                    animate={{ opacity: 1, x: 0 }}
                    transition={{ duration: 0.4, delay: (index + 1) * 0.05 }}
                  >
                    <Label htmlFor={field.id}>{field.label}</Label>
                    <Input
                      id={field.id}
                      name={field.id}
                      type={field.type}
                      value={form[field.id]}
                      onChange={handleChange}
                      className={errors[field.id] ? 'border-red-500' : ''}
                      placeholder={`Enter ${field.label.toLowerCase()}`}
                      required
                    />
                    {errors[field.id] && <p className="mt-1 text-sm text-red-500">{errors[field.id]}</p>}
                  </motion.div>
                ))}
              </>
            )}
            {[
              { id: 'ctc', label: 'CTC', type: 'number' },
              { id: 'basic', label: 'Basic', type: 'number' },
              { id: 'inHand', label: 'In Hand', type: 'number' },
            ].map((field, index) => (
              <motion.div
                key={field.id}
                initial={{ opacity: 0, x: -20 }}
                animate={{ opacity: 1, x: 0 }}
                transition={{ duration: 0.4, delay: (form.paymentType === 'Bank Transfer' ? 5 : 2) * 0.05 + index * 0.05 }}
              >
                <Label htmlFor={field.id}>{field.label}</Label>
                <Input
                  id={field.id}
                  name={field.id}
                  type={field.type}
                  value={form[field.id]}
                  onChange={handleChange}
                  className={errors[field.id] ? 'border-red-500' : ''}
                  placeholder={`Enter ${field.label.toLowerCase()}`}
                  required
                  min="0"
                />
                {errors[field.id] && <p className="mt-1 text-sm text-red-500">{errors[field.id]}</p>}
              </motion.div>
            ))}
          </div>
        );
        
      default:
        return null;
    }
  };

  return (
    <ContentLayout title="Add Employee">
      <motion.div
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.5 }}
        className="w-full max-w-4xl mx-auto"
      >
        <Card className="shadow-lg border">
          <CardContent className="p-6">
            <div className="mb-6">
              <h2 className="text-xl font-semibold">
                {step === 1 && 'Basic Information'}
                {step === 2 && 'Employee Position'}
                {step === 3 && 'Statutory Information'}
                {step === 4 && 'Document Upload'}
                {step === 5 && 'Payment Information'}
              </h2>
              <div className="flex justify-between mt-2 gap-1">
                {[1, 2, 3, 4, 5].map(s => (
                  <div key={s} className={`h-2 flex-1 rounded ${s <= step ? 'bg-blue-600' : 'bg-gray-200'}`} />
                ))}
              </div>
            </div>
            
            {/* Excel Upload Section */}
            <div className="flex flex-wrap items-center gap-4 mb-6 p-4 bg-gray-50 rounded-lg">
              <Button type="button" variant="outline" onClick={handleDownloadTemplate}>
                Download Excel Template
              </Button>
              <Input
                type="file"
                accept=".xlsx,.xls"
                onChange={e => setExcelFile(e.target.files[0])}
                className="max-w-xs"
              />
              <Button
                type="button"
                onClick={handleExcelUpload}
                disabled={!excelFile || excelUploading}
              >
                {excelUploading ? 'Uploading...' : 'Upload Excel'}
              </Button>
            </div>
            
            {excelUploadResult && (
              <div className="mb-6">
                {excelUploadResult.success && excelUploadResult.success.length > 0 && (
                  <div className="p-3 bg-green-100 text-green-800 rounded mb-2">
                    {excelUploadResult.success.length} employees created successfully.
                  </div>
                )}
                {excelUploadResult.errors && excelUploadResult.errors.length > 0 && (
                  <div className="p-3 bg-red-100 text-red-800 rounded">
                    <strong>Errors:</strong>
                    <ul className="list-disc list-inside mt-2">
                      {excelUploadResult.errors.map((err, idx) => (
                        <li key={idx}>{err.error}</li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            )}
            {errors.excel && <p className="mb-4 text-sm text-red-500">{errors.excel}</p>}
            
            <form onSubmit={step === 5 ? handleSubmit : handleNext}>
              {renderStep()}
              {errors.submit && (
                <p className="mt-4 text-sm text-red-500 text-center">{errors.submit}</p>
              )}
              <div className="mt-6 flex justify-between">
                {step > 1 && (
                  <Button
                    type="button"
                    onClick={handlePrevious}
                    className="bg-gray-600 hover:bg-gray-700 text-white"
                  >
                    Previous
                  </Button>
                )}
                <Button
                  type={step === 5 ? 'submit' : 'button'}
                  onClick={step < 5 ? handleNext : undefined}
                  disabled={loading}
                  className="bg-blue-600 hover:bg-blue-700 text-white ml-auto"
                >
                  {loading ? 'Submitting...' : step === 5 ? 'Submit' : 'Next'}
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>
      </motion.div>
    </ContentLayout>
  );
}

export default EmployeeForm;