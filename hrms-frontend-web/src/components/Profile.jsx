import React, { useEffect, useState, useContext } from 'react';
import { useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import { Button } from '../components/ui/button';
import { Input } from '../components/ui/input';
import { Label } from '../components/ui/label';
import { Card, CardContent } from '../components/ui/card';
import { Skeleton } from '../components/ui/skeleton';
import api from '../services/api';
import { AuthContext } from '../context/AuthContext';
import ContentLayout from './ContentLayout';
import { useFileHandler } from '../hooks/useFileHandler';

function Profile() {
  const { user } = useContext(AuthContext);
  const navigate = useNavigate();
  const [profile, setProfile] = useState({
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
    aadharNumber: '',
    bloodGroup: '',
    gender: '',
    maritalStatus: '',
    spouseName: '',
    emergencyContactName: '',
    emergencyContactNumber: '',
    dateOfJoining: '',
    reportingManager: { name: '' },
    status: '',
    dateOfResigning: '',
    employeeType: '',
    probationPeriod: '',
    confirmationDate: '',
    referredBy: '',
    loginType: '',
    designation: '',
    location: '',
    department: { _id: '', name: '' },
    panNumber: '',
    pfNumber: '',
    uanNumber: '',
    esiNumber: '',
    documents: [],
    profilePicture: '',
    paymentType: '',
    bankDetails: {
      bankName: '',
      bankBranch: '',
      accountNumber: '',
      ifscCode: '',
    },
    locked: false,
    basicInfoLocked: false,
    positionLocked: false,
    statutoryLocked: false,
    documentsLocked: false,
    paymentLocked: false,
  });
  
  // ✅ NEW: Document metadata state
  const [documentMetadata, setDocumentMetadata] = useState([]);
  
  const [uploadedDocIds, setUploadedDocIds] = useState({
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
  
  const [pendingUploads, setPendingUploads] = useState({});
  const [recentlySaved, setRecentlySaved] = useState({});
  const [autoSaveErrors, setAutoSaveErrors] = useState({});

  const [isLocked, setIsLocked] = useState(true);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [fileErrors, setFileErrors] = useState({});
  const [step, setStep] = useState(1);
  const [refresh, setRefresh] = useState(false);

  const { fileSrc: profilePictureSrc, error: profilePictureError, handleViewFile: handleViewProfilePicture } = useFileHandler(profile.profilePicture);

  const lockedFields = [
    'employeeId',
    'userId',
    'email',
    'dateOfJoining',
    'reportingManager.name',
    'status',
    'employeeType',
    'probationPeriod',
    'confirmationDate',
    'loginType',
    'referredBy',
    'designation',
    'department.name',
    'paymentType',
  ];

  // ✅ FIXED: Enhanced document checking with metadata
  const isDocumentUploaded = (docId) => {
    // Check in document metadata
    const hasMetadata = documentMetadata.some(meta => meta.fieldname === docId);
    
    // Check in uploadedDocIds
    const hasUploadedId = uploadedDocIds[docId] !== null;
    
    // Special handling for profile picture
    if (docId === 'profilePicture') {
      return profile.profilePicture !== null && profile.profilePicture !== '';
    }
    
    return hasMetadata || hasUploadedId;
  };

  // ✅ NEW: Get actual document ID for viewing
  const getDocumentId = (fieldname) => {
    // First check uploadedDocIds (most recent)
    if (uploadedDocIds[fieldname]) {
      return uploadedDocIds[fieldname];
    }
    
    // Then check document metadata
    const meta = documentMetadata.find(m => m.fieldname === fieldname);
    if (meta) {
      return meta.id;
    }
    
    // For profile picture
    if (fieldname === 'profilePicture' && profile.profilePicture) {
      return profile.profilePicture;
    }
    
    return null;
  };

  const getDocumentProgress = () => {
    const requiredDocs = [
      'tenthTwelfthDocs',
      'graduationDocs',
      'panCard',
      'aadharCard',
      'bankPassbook',
      'medicalCertificate',
      'backgroundVerification',
      'profilePicture'
    ];

    let uploaded = 0;

    requiredDocs.forEach(docId => {
      if (isDocumentUploaded(docId)) {
        uploaded++;
      }
    });

    if (isDocumentUploaded('postgraduationDocs')) uploaded++;
    if (isDocumentUploaded('experienceCertificate')) uploaded++;
    if (isDocumentUploaded('salarySlips')) uploaded++;

    return {
      uploaded,
      required: requiredDocs.length,
      total: requiredDocs.length + 3
    };
  };

  useEffect(() => {
    const fetchProfile = async () => {
      setLoading(true);
      setError(null);
      try {
        // ✅ FIXED: Fetch both employee data and document metadata
        const [empRes, docRes] = await Promise.all([
          api.get(`/employees/${user.id}`),
          api.get(`/employees/${user.id}/documents`)
        ]);

        let departmentObj = { _id: '', name: '' };
        if (empRes.data.department) {
          if (Array.isArray(empRes.data.department) && empRes.data.department.length > 0) {
            const firstDept = empRes.data.department[0];
            departmentObj = {
              _id: firstDept._id || '',
              name: firstDept.name || ''
            };
          } else if (empRes.data.department._id) {
            departmentObj = {
              _id: empRes.data.department._id,
              name: empRes.data.department.name || ''
            };
          }
        }

        setProfile({
          ...empRes.data,
          department: departmentObj,
          dateOfBirth: empRes.data.dateOfBirth ? new Date(empRes.data.dateOfBirth).toISOString().split('T')[0] : '',
          dateOfJoining: empRes.data.dateOfJoining ? new Date(empRes.data.dateOfJoining).toISOString().split('T')[0] : '',
          dateOfResigning: empRes.data.dateOfResigning ? new Date(empRes.data.dateOfResigning).toISOString().split('T')[0] : '',
          confirmationDate: empRes.data.confirmationDate ? new Date(empRes.data.confirmationDate).toISOString().split('T')[0] : '',
        });

        // ✅ NEW: Set document metadata
        setDocumentMetadata(docRes.data || []);

        setIsLocked(empRes.data.locked || false);
        
        console.log('✅ Profile loaded, documents:', empRes.data.documents);
        console.log('✅ Document metadata:', docRes.data);
      } catch (err) {
        console.error('Error fetching profile:', err);
        if (err.response?.status === 401 || err.response?.status === 403) {
          localStorage.removeItem('token');
          navigate('/login');
        } else {
          setError('Failed to fetch profile.');
        }
      } finally {
        setLoading(false);
      }
    };

    if (user?.id) fetchProfile();
    else navigate('/login');
  }, [user, navigate, refresh]);

  const handleChange = (e) => {
    const { name, value, files: fileList } = e.target;

    if (!fileList || !fileList[0]) {
      if (name.includes('.')) {
        const [parent, child] = name.split('.');
        setProfile(prev => ({
          ...prev,
          [parent]: { ...prev[parent], [child]: value },
        }));
      } else {
        setProfile(prev => {
          const updated = { ...prev, [name]: value };
          if (name === 'status') {
            updated.dateOfResigning = value === 'Working' ? '' : updated.dateOfResigning;
          }
          return updated;
        });
      }
      return;
    }

    const file = fileList[0];
    const newErrors = { ...fileErrors };

    if (name === 'profilePicture') {
      if (!['image/jpeg', 'image/jpg'].includes(file.type)) {
        newErrors[name] = 'Profile Picture must be JPEG/JPG';
      } else if (file.size > 5 * 1024 * 1024) {
        newErrors[name] = 'Max 5MB allowed';
      }
    } else {
      if (file.type !== 'application/pdf') {
        newErrors[name] = 'Only PDF allowed';
      } else {
        const maxSize = ['salarySlips', 'panCard', 'aadharCard', 'bankPassbook'].includes(name)
          ? 1 * 1024 * 1024
          : ['medicalCertificate', 'backgroundVerification'].includes(name)
            ? 2 * 1024 * 1024
            : 5 * 1024 * 1024;

        if (file.size > maxSize) {
          newErrors[name] = `Max ${maxSize / (1024 * 1024)}MB allowed`;
        }
      }
    }

    setFileErrors(newErrors);
    if (newErrors[name]) return;

    setPendingUploads(prev => ({ ...prev, [name]: true }));
    setAutoSaveErrors(prev => { const n = { ...prev }; delete n[name]; return n; });
    setRecentlySaved(prev => { const n = { ...prev }; delete n[name]; return n; });

    const formData = new FormData();
    formData.append(name, file);

    api.put(`/employees/${user.id}`, formData, {
      headers: { 'Content-Type': 'multipart/form-data' },
    })
      .then(res => {
        console.log(`✅ Uploaded ${name}:`, res.data);

        if (name === 'profilePicture') {
          setProfile(prev => ({
            ...prev,
            profilePicture: res.data.profilePicture || prev.profilePicture,
          }));
        } else {
          const newDocId = res.data.documents && res.data.documents.length > 0 
            ? res.data.documents[res.data.documents.length - 1] 
            : null;
          
          setUploadedDocIds(prev => ({
            ...prev,
            [name]: newDocId
          }));

          setProfile(prev => ({
            ...prev,
            documents: [...new Set([...prev.documents, ...(res.data.documents || [])])],
          }));
        }

        // ✅ NEW: Refresh document metadata after upload
        api.get(`/employees/${user.id}/documents`)
          .then(docRes => {
            setDocumentMetadata(docRes.data || []);
          })
          .catch(err => console.warn('Failed to refresh document metadata:', err));

        setRecentlySaved(prev => ({ ...prev, [name]: true }));
        setFiles(prev => ({ ...prev, [name]: null }));
      })
      .catch(err => {
        const msg = err.response?.data?.message || 'Upload failed';
        setAutoSaveErrors(prev => ({ ...prev, [name]: msg }));
      })
      .finally(() => {
        setPendingUploads(prev => { const n = { ...prev }; delete n[name]; return n; });
      });
  };

  const handleSubmit = async (e) => {
    e.preventDefault();

    if (step === 4) {
      alert('Documents are auto-saved. Click Next to continue.');
      return;
    }

    if (step === 1 && profile.basicInfoLocked) return alert('Basic Information is locked.');
    if (step === 2 && profile.positionLocked) return alert('Position Information is locked.');
    if (step === 3 && profile.statutoryLocked) return alert('Statutory Information is locked.');

    setLoading(true);

    const formData = new FormData();
    Object.keys(profile).forEach(key => {
      if (key === 'department' || key === 'reportingManager' || key === 'bankDetails') {
        formData.append(key, JSON.stringify(profile[key]));
      } else if (key !== 'documents' && profile[key]) {
        formData.append(key, profile[key]);
      }
    });

    try {
      const res = await api.put(`/employees/${user.id}`, formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });

      alert(res.data.message || 'Profile updated successfully');

      let deptObj = { _id: '', name: '' };
      if (res.data.department) {
        if (Array.isArray(res.data.department) && res.data.department.length) {
          const d = res.data.department[0];
          deptObj = { _id: d._id || '', name: d.name || '' };
        } else if (res.data.department._id) {
          deptObj = { _id: res.data.department._id, name: res.data.department.name || '' };
        }
      }

      setProfile({
        ...profile,
        ...res.data,
        department: deptObj,
      });

      setFiles({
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

      setRefresh(prev => !prev);
    } catch (err) {
      alert(err.response?.data?.message || 'Failed to update profile');
    } finally {
      setLoading(false);
    }
  };

  // ✅ FIXED: File viewer component that uses actual document ID
  const FileViewer = ({ fieldname }) => {
    const docId = getDocumentId(fieldname);
    const { handleViewFile } = useFileHandler(docId);
    
    if (!docId) {
      return <span className="text-gray-500 text-sm">Not uploaded</span>;
    }
    
    return (
      <button
      type="button"
        onClick={handleViewFile}
        className="text-blue-600 hover:underline block mt-1 text-sm font-medium"
      >
        View Uploaded
      </button>
    );
  };

  const renderStep = () => {
    switch (step) {
      case 1:
        return (
          <>
            <div className="flex justify-center mb-4">
              {profilePictureError ? (
                <p className="text-red-500">Failed to load profile picture</p>
              ) : (
                <img
                  src={profilePictureSrc || 'https://via.placeholder.com/96?text=User'}
                  alt="Profile"
                  className="w-24 h-24 rounded-full object-cover border border-gray-200"
                />
              )}
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <Label htmlFor="employeeId">Employee No.</Label>
                <Input
                  id="employeeId"
                  name="employeeId"
                  type="text"
                  value={profile.employeeId}
                  onChange={handleChange}
                  disabled={lockedFields.includes('employeeId') || profile.basicInfoLocked}
                  className="mt-1"
                />
              </div>
              <div>
                <Label htmlFor="userId">User ID</Label>
                <Input
                  id="userId"
                  name="userId"
                  type="text"
                  value={profile.userId}
                  onChange={handleChange}
                  disabled={lockedFields.includes('userId') || profile.basicInfoLocked}
                  className="mt-1"
                />
              </div>
              <div>
                <Label htmlFor="name">Name</Label>
                <Input
                  id="name"
                  name="name"
                  type="text"
                  value={profile.name}
                  onChange={handleChange}
                  disabled={profile.basicInfoLocked}
                  required
                  className="mt-1"
                />
              </div>
              <div>
                <Label htmlFor="dateOfBirth">Date of Birth</Label>
                <Input
                  id="dateOfBirth"
                  name="dateOfBirth"
                  type="date"
                  value={profile.dateOfBirth}
                  onChange={handleChange}
                  disabled={profile.basicInfoLocked}
                  className="mt-1"
                />
              </div>
              <div>
                <Label htmlFor="fatherName">Father Name</Label>
                <Input
                  id="fatherName"
                  name="fatherName"
                  type="text"
                  value={profile.fatherName}
                  onChange={handleChange}
                  disabled={profile.basicInfoLocked}
                  className="mt-1"
                />
              </div>
              <div>
                <Label htmlFor="motherName">Mother Name</Label>
                <Input
                  id="motherName"
                  name="motherName"
                  type="text"
                  value={profile.motherName}
                  onChange={handleChange}
                  disabled={profile.basicInfoLocked}
                  className="mt-1"
                />
              </div>
              <div>
                <Label htmlFor="mobileNumber">Mobile Number</Label>
                <Input
                  id="mobileNumber"
                  name="mobileNumber"
                  type="tel"
                  value={profile.mobileNumber}
                  onChange={handleChange}
                  disabled={profile.basicInfoLocked}
                  required
                  className="mt-1"
                />
              </div>
              <div>
                <Label htmlFor="permanentAddress">Permanent Address</Label>
                <Input
                  id="permanentAddress"
                  name="permanentAddress"
                  type="text"
                  value={profile.permanentAddress}
                  onChange={handleChange}
                  disabled={profile.basicInfoLocked}
                  className="mt-1"
                />
              </div>
              <div>
                <Label htmlFor="currentAddress">Current Address</Label>
                <Input
                  id="currentAddress"
                  name="currentAddress"
                  type="text"
                  value={profile.currentAddress}
                  onChange={handleChange}
                  disabled={profile.basicInfoLocked}
                  className="mt-1"
                />
              </div>
              <div>
                <Label htmlFor="email">Username (Email)</Label>
                <Input
                  id="email"
                  name="email"
                  type="email"
                  value={profile.email}
                  onChange={handleChange}
                  disabled={true}
                  className="mt-1 bg-gray-100 cursor-not-allowed"
                  title="Username cannot be changed. Contact HR if needed."
                />
              </div>
              <div>
                <Label htmlFor="aadharNumber">Aadhar Number</Label>
                <Input
                  id="aadharNumber"
                  name="aadharNumber"
                  type="text"
                  value={profile.aadharNumber}
                  onChange={handleChange}
                  disabled={profile.basicInfoLocked}
                  className="mt-1"
                />
              </div>
              <div>
                <Label htmlFor="bloodGroup">Blood Group</Label>
                <select
                  id="bloodGroup"
                  name="bloodGroup"
                  value={profile.bloodGroup}
                  onChange={handleChange}
                  disabled={profile.basicInfoLocked}
                  className="mt-1 block w-full rounded-md border shadow-sm focus:border-blue-500 focus:ring focus:ring-blue-500 focus:ring-opacity-50 disabled:bg-gray-100 bg-white dark:bg-black"
                >
                  <option value="">Select</option>
                  {['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'].map(bg => (
                    <option key={bg} value={bg}>{bg}</option>
                  ))}
                </select>
              </div>
              <div>
                <Label htmlFor="gender">Gender</Label>
                <select
                  id="gender"
                  name="gender"
                  value={profile.gender}
                  onChange={handleChange}
                  disabled={profile.basicInfoLocked}
                  className="mt-1 block w-full rounded-md border shadow-sm focus:border-blue-500 focus:ring focus:ring-blue-500 focus:ring-opacity-50 disabled:bg-gray-100 bg-white dark:bg-black"
                >
                  <option value="">Select</option>
                  <option value="Male">Male</option>
                  <option value="Female">Female</option>
                  <option value="Other">Other</option>
                </select>
              </div>
              <div>
                <Label htmlFor="maritalStatus">Marital Status</Label>
                <select
                  id="maritalStatus"
                  name="maritalStatus"
                  value={profile.maritalStatus}
                  onChange={handleChange}
                  disabled={profile.basicInfoLocked}
                  className="mt-1 block w-full rounded-md border shadow-sm focus:border-blue-500 focus:ring focus:ring-blue-500 focus:ring-opacity-50 disabled:bg-gray-100 bg-white dark:bg-black"
                >
                  <option value="">Select</option>
                  <option value="Single">Single</option>
                  <option value="Married">Married</option>
                </select>
              </div>
              {profile.maritalStatus === 'Married' && (
                <div>
                  <Label htmlFor="spouseName">Spouse Name</Label>
                  <Input
                    id="spouseName"
                    name="spouseName"
                    type="text"
                    value={profile.spouseName}
                    onChange={handleChange}
                    disabled={profile.basicInfoLocked}
                    className="mt-1"
                  />
                </div>
              )}
              <div>
                <Label htmlFor="emergencyContactName">Emergency Contact Name</Label>
                <Input
                  id="emergencyContactName"
                  name="emergencyContactName"
                  type="text"
                  value={profile.emergencyContactName}
                  onChange={handleChange}
                  disabled={profile.basicInfoLocked}
                  className="mt-1"
                />
              </div>
              <div>
                <Label htmlFor="emergencyContactNumber">Emergency Contact Number</Label>
                <Input
                  id="emergencyContactNumber"
                  name="emergencyContactNumber"
                  type="tel"
                  value={profile.emergencyContactNumber}
                  onChange={handleChange}
                  disabled={profile.basicInfoLocked}
                  className="mt-1"
                />
              </div>
              <div>
                <Label htmlFor="dateOfJoining">Date of Joining</Label>
                <Input
                  id="dateOfJoining"
                  name="dateOfJoining"
                  type="date"
                  value={profile.dateOfJoining}
                  onChange={handleChange}
                  disabled={lockedFields.includes('dateOfJoining') || profile.basicInfoLocked}
                  className="mt-1"
                />
              </div>
              <div>
                <Label htmlFor="reportingManager.name">Reporting Manager</Label>
                <Input
                  id="reportingManager.name"
                  name="reportingManager.name"
                  type="text"
                  value={profile.reportingManager.name}
                  onChange={handleChange}
                  disabled={lockedFields.includes('reportingManager.name') || profile.basicInfoLocked}
                  className="mt-1"
                />
              </div>
              <div>
                <Label htmlFor="status">Status</Label>
                <select
                  id="status"
                  name="status"
                  value={profile.status}
                  onChange={handleChange}
                  disabled={lockedFields.includes('status') || profile.basicInfoLocked}
                  className="mt-1 block w-full rounded-md border shadow-sm bg-white dark:bg-black"
                >
                  <option value="">Select</option>
                  <option value="Working">Working</option>
                  <option value="Resigned">Resigned</option>
                </select>
              </div>
              {profile.status === 'Resigned' && (
                <div>
                  <Label htmlFor="dateOfResigning">Date of Resigning</Label>
                  <Input
                    id="dateOfResigning"
                    name="dateOfResigning"
                    type="date"
                    value={profile.dateOfResigning}
                    onChange={handleChange}
                    disabled={profile.basicInfoLocked}
                    className="mt-1"
                  />
                </div>
              )}
              {profile.status === 'Working' && (
                <>
                  <div>
                    <Label htmlFor="employeeType">Employee Type</Label>
                    <Input
                      id="employeeType"
                      name="employeeType"
                      type="text"
                      value={profile.employeeType}
                      onChange={handleChange}
                      disabled={true}
                      className="mt-1 bg-gray-100 cursor-not-allowed"
                      title="Employee type is set by HR and cannot be changed"
                    />
                  </div>
                  {profile.employeeType === 'Probation' && (
                    <>
                      <div>
                        <Label htmlFor="probationPeriod">Probation Period (Months)</Label>
                        <Input
                          id="probationPeriod"
                          name="probationPeriod"
                          type="text"
                          value={profile.probationPeriod}
                          onChange={handleChange}
                          disabled={lockedFields.includes('probationPeriod') || profile.basicInfoLocked}
                          className="mt-1"
                        />
                      </div>
                      <div>
                        <Label htmlFor="confirmationDate">Confirmation Date</Label>
                        <Input
                          id="confirmationDate"
                          name="confirmationDate"
                          type="date"
                          value={profile.confirmationDate}
                          onChange={handleChange}
                          disabled={lockedFields.includes('confirmationDate') || profile.basicInfoLocked}
                          className="mt-1"
                        />
                      </div>
                    </>
                  )}
                </>
              )}
              <div>
                <Label htmlFor="referredBy">Referred By</Label>
                <Input
                  id="referredBy"
                  name="referredBy"
                  type="text"
                  value={profile.referredBy}
                  onChange={handleChange}
                  disabled={lockedFields.includes('referredBy') || profile.basicInfoLocked}
                  className="mt-1"
                />
              </div>
              <div>
                <Label htmlFor="loginType">Login Type</Label>
                <Input
                  id="loginType"
                  name="loginType"
                  type="text"
                  value={profile.loginType}
                  onChange={handleChange}
                  disabled={lockedFields.includes('loginType') || profile.basicInfoLocked}
                  className="mt-1"
                />
              </div>
            </div>
          </>
        );
      case 2:
        return (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <Label htmlFor="designation">Designation</Label>
              <Input
                id="designation"
                name="designation"
                type="text"
                value={profile.designation}
                onChange={handleChange}
                disabled={lockedFields.includes('designation') || profile.positionLocked}
                className="mt-1"
              />
            </div>
            <div>
              <Label htmlFor="location">Location</Label>
              <Input
                id="location"
                name="location"
                type="text"
                value={profile.location}
                onChange={handleChange}
                disabled={profile.positionLocked}
                className="mt-1"
              />
            </div>
            <div>
              <Label htmlFor="department.name">Department</Label>
              <Input
                id="department.name"
                name="department.name"
                type="text"
                value={profile.department.name}
                onChange={handleChange}
                disabled={lockedFields.includes('department.name') || profile.positionLocked}
                className="mt-1"
              />
            </div>
          </div>
        );
      case 3:
        return (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <Label htmlFor="panNumber">PAN Number</Label>
              <Input
                id="panNumber"
                name="panNumber"
                type="text"
                value={profile.panNumber}
                onChange={handleChange}
                disabled={profile.statutoryLocked}
                className="mt-1"
              />
            </div>
            <div>
              <Label htmlFor="pfNumber">PF Number</Label>
              <Input
                id="pfNumber"
                name="pfNumber"
                type="text"
                value={profile.pfNumber}
                onChange={handleChange}
                disabled={profile.statutoryLocked}
                className="mt-1"
              />
            </div>
            <div>
              <Label htmlFor="uanNumber">UAN Number</Label>
              <Input
                id="uanNumber"
                name="uanNumber"
                type="text"
                value={profile.uanNumber}
                onChange={handleChange}
                disabled={profile.statutoryLocked}
                className="mt-1"
              />
            </div>
            <div>
              <Label htmlFor="esiNumber">ESI Number</Label>
              <Input
                id="esiNumber"
                name="esiNumber"
                type="text"
                value={profile.esiNumber}
                onChange={handleChange}
                disabled={profile.statutoryLocked}
                className="mt-1"
              />
            </div>
          </div>
        );
      case 4: {
        const progress = getDocumentProgress();

        return (
          <>
            {profile.documentsLocked && (
              <div className="mb-6 p-4 bg-red-50 border border-red-200 rounded-lg text-red-700">
                <strong>Document upload is currently locked by HR.</strong><br />
                Please contact HR to unlock this section.
              </div>
            )}

            <div className="mb-6 p-4 bg-blue-50 rounded-lg border border-blue-200">
              <div className="flex justify-between mb-2">
                <span className="font-medium">Document Upload Progress</span>
                <span className="font-semibold">
                  {progress.uploaded} / {progress.total}
                </span>
              </div>
              <div className="w-full bg-blue-200 rounded-full h-2.5">
                <div
                  className="bg-blue-600 h-2.5 rounded-full transition-all duration-300"
                  style={{ width: `${(progress.uploaded / progress.total) * 100}%` }}
                />
              </div>
              <div className="mt-2 text-sm">
                {progress.uploaded >= progress.required ? (
                  <span className="text-green-700 flex items-center gap-1">
                    <svg className="w-4 h-4" fill="currentColor" viewBox="0 0 20 20">
                      <path fillRule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zm-1-11a1 1 0 112 0v4a1 1 0 11-2 0V7zm1 8a1 1 0 100-2 1 1 0 000 2z" clipRule="evenodd" />
                    </svg>
                    All required documents uploaded!
                  </span>
                ) : (
                  <span className="text-amber-700">
                    {progress.required - progress.uploaded} required document(s) remaining
                  </span>
                )}
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              {[
                { id: 'tenthTwelfthDocs', label: '10th & 12th Certificates (PDF, 5MB) *', accept: 'application/pdf' },
                { id: 'graduationDocs', label: 'Graduation Certificates (PDF, 5MB) *', accept: 'application/pdf' },
                { id: 'postgraduationDocs', label: 'Postgraduation/PhD Certificates (PDF, 5MB, Optional)', accept: 'application/pdf' },
                { id: 'experienceCertificate', label: 'Experience Certificate (PDF, 5MB, Optional)', accept: 'application/pdf' },
                { id: 'salarySlips', label: 'Last 3 Months Salary Slips (PDF, 1MB)', accept: 'application/pdf' },
                { id: 'panCard', label: 'PAN Card (PDF, 1MB) *', accept: 'application/pdf' },
                { id: 'aadharCard', label: 'Aadhar Card (PDF, 1MB) *', accept: 'application/pdf' },
                { id: 'bankPassbook', label: 'Bank Passbook/Cancelled Cheque (PDF, 1MB) *', accept: 'application/pdf' },
                { id: 'medicalCertificate', label: 'Medical Fitness Certificate (PDF, 2MB) *', accept: 'application/pdf' },
                { id: 'backgroundVerification', label: 'Background Verification (PDF, 2MB) *', accept: 'application/pdf' },
                { id: 'profilePicture', label: 'Profile Picture (JPG/JPEG, 5MB) *', accept: 'image/jpeg,image/jpg' },
              ].map((doc) => {
                const isUploaded = isDocumentUploaded(doc.id);
                const isUploading = !!pendingUploads[doc.id];
                const hasError = !!autoSaveErrors[doc.id];
                const justSaved = !!recentlySaved[doc.id];

                return (
                  <div
                    key={doc.id}
                    className={`p-4 border rounded-lg transition-colors ${
                      isUploaded ? 'bg-green-50 border-green-200' : ''
                    } ${hasError ? 'border-red-300 bg-red-50' : ''}`}
                  >
                    <Label className="flex items-center gap-2 font-medium">
                      {isUploaded && <span className="text-green-600">✓</span>}
                      {doc.label}
                    </Label>

                    {/* ✅ FIXED: Always show view button if uploaded */}
                    {isUploaded && (
                      <div className="mt-2 flex items-center gap-4 text-sm">
                        <FileViewer fieldname={doc.id} />
                        {!isUploading && <span className="text-green-700">Uploaded ✓</span>}
                      </div>
                    )}

                    <Input
                      type="file"
                      name={doc.id}
                      accept={doc.accept}
                      onChange={handleChange}
                      disabled={profile.documentsLocked || isUploading}
                      className={`
                        mt-3 w-full
                        ${isUploading ? 'opacity-60 cursor-wait' : ''}
                        ${justSaved ? 'border-green-500 ring-1 ring-green-500' : ''}
                        ${hasError ? 'border-red-500' : ''}
                      `}
                    />

                    {isUploading && (
                      <p className="mt-2 text-sm text-blue-600 animate-pulse flex items-center gap-2">
                        <span className="w-4 h-4 border-2 border-blue-500 border-t-transparent rounded-full animate-spin" />
                        Uploading...
                      </p>
                    )}

                    {justSaved && !hasError && (
                      <p className="mt-2 text-sm text-green-600 font-medium">✓ Successfully saved</p>
                    )}

                    {hasError && (
                      <p className="mt-2 text-sm text-red-600">{autoSaveErrors[doc.id]}</p>
                    )}

                    {fileErrors[doc.id] && (
                      <p className="mt-2 text-sm text-red-500">{fileErrors[doc.id]}</p>
                    )}
                  </div>
                );
              })}
            </div>

            <div className="mt-8 text-sm text-gray-600 text-center">
              {profile.documentsLocked
                ? 'Section is locked — contact HR to enable editing'
                : 'All changes are automatically saved'}
            </div>
          </>
        );
      }
      default:
        return null;
    }
  };

  const isSaveDisabled = () => {
    if (loading) return true;
    if (step === 4) return true;
    if (step === 1 && profile.basicInfoLocked) return true;
    if (step === 2 && profile.positionLocked) return true;
    if (step === 3 && profile.statutoryLocked) return true;
    return false;
  };

  if (loading) return <ContentLayout title="Profile"><Skeleton className="h-64 w-full" /></ContentLayout>;
  if (error) return <ContentLayout title="Profile"><p className="text-red-500">{error}</p></ContentLayout>;

  return (
    <ContentLayout title="Profile">
      <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} className="max-w-4xl mx-auto">
        <Card className="shadow-lg">
          <CardContent className="p-6">
            <form onSubmit={handleSubmit}>
              <div className="mb-6">
                <h2 className="text-xl font-semibold">
                  {step === 1 && 'Basic Information'}
                  {step === 2 && 'Employee Position'}
                  {step === 3 && 'Statutory Information'}
                  {step === 4 && 'Document Upload'}
                </h2>
                <div className="flex mt-2 gap-1">
                  {[1, 2, 3, 4].map(s => (
                    <div key={s} className={`h-2 flex-1 rounded ${s <= step ? 'bg-blue-600' : 'bg-gray-200'}`} />
                  ))}
                </div>
              </div>

              {renderStep()}

              <div className="mt-8 flex justify-between">
                {step > 1 && (
                  <Button type="button" onClick={() => setStep(step - 1)} variant="outline">
                    Previous
                  </Button>
                )}

                <div className="flex gap-3 ml-auto">
                  {step < 4 && (
                    <Button type="button" onClick={() => setStep(step + 1)} variant="default">
                      Next
                    </Button>
                  )}

                  {step < 4 && (
                    <Button
                      type="submit"
                      disabled={isSaveDisabled() || loading}
                      className={isSaveDisabled() ? 'opacity-60 cursor-not-allowed' : ''}
                    >
                      {loading ? 'Saving...' : 'Save'}
                    </Button>
                  )}
                </div>
              </div>
            </form>
          </CardContent>
        </Card>
      </motion.div>
    </ContentLayout>
  );
}

export default Profile;