import React, { useState, useEffect } from 'react';
import { motion } from 'framer-motion';
import { Button } from '../components/ui/button';
import { Card, CardContent } from '../components/ui/card';
import { Dialog, DialogContent, DialogTitle, DialogDescription } from '../components/ui/dialog';
import { AuthContext } from '../context/AuthContext';
import api from '../services/api';
import { useFileHandler } from '../hooks/useFileHandler';

function EmployeeDetails({ employee, onClose, isAdmin, onLockToggle, onEmployeeUpdate }) {
  const { user } = React.useContext(AuthContext);
  const [step, setStep] = useState(1);
  const [canApplyEmergencyLeave, setCanApplyEmergencyLeave] = useState(employee.canApplyEmergencyLeave || false);
  
  // ✅ NEW: Document metadata state
  const [documentMetadata, setDocumentMetadata] = useState([]);
  const [loadingDocs, setLoadingDocs] = useState(true);

  // ✅ NEW: Fetch document metadata
  useEffect(() => {
    const fetchDocumentMetadata = async () => {
      try {
        setLoadingDocs(true);
        const response = await api.get(`/employees/${employee._id}/documents`);
        setDocumentMetadata(response.data || []);
        console.log('✅ Loaded document metadata:', response.data);
      } catch (err) {
        console.error('Failed to fetch document metadata:', err);
        setDocumentMetadata([]);
      } finally {
        setLoadingDocs(false);
      }
    };

    if (employee._id) {
      fetchDocumentMetadata();
    }
  }, [employee._id]);

  // Format date for display
  const formatDate = (date) => {
    return date ? new Date(date).toISOString().split('T')[0] : 'N/A';
  };

  // Handle emergency leave toggle
  const handleEmergencyLeaveToggle = async () => {
    try {
      const response = await api.patch(`/employees/${employee._id}/emergency-leave-permission`);
      setCanApplyEmergencyLeave(response.data.canApplyEmergencyLeave);
      if (onEmployeeUpdate) {
        onEmployeeUpdate({ ...employee, canApplyEmergencyLeave: response.data.canApplyEmergencyLeave });
      }
      alert('Emergency Leave permission updated successfully');
    } catch (err) {
      console.error('Error toggling Emergency Leave permission:', err);
      alert('Failed to update Emergency Leave permission');
    }
  };

  // Simplified toggle visibility: Admin, HOD, or CEO can toggle
  const canShowEmergencyToggle = () => {
    if (!user || !employee) return false;
    return ['Admin', 'HOD', 'CEO'].includes(user.loginType);
  };

  // ✅ NEW: Document labels mapping
  const getDocumentLabel = (fieldname) => {
    const labels = {
      profilePicture: 'Profile Picture',
      tenthTwelfthDocs: '10th & 12th Certificates',
      graduationDocs: 'Graduation Certificates',
      postgraduationDocs: 'Postgraduation/PhD Certificates',
      experienceCertificate: 'Experience Certificate',
      salarySlips: 'Last 3 Months Salary Slips',
      panCard: 'PAN Card',
      aadharCard: 'Aadhar Card',
      bankPassbook: 'Bank Passbook/Cancelled Cheque',
      medicalCertificate: 'Medical Fitness Certificate',
      backgroundVerification: 'Background Verification'
    };
    return labels[fieldname] || fieldname;
  };

  // ✅ NEW: Check document completion
  const getDocumentCompletion = () => {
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

    const optionalDocs = [
      'postgraduationDocs',
      'experienceCertificate',
      'salarySlips'
    ];

    const uploadedRequired = requiredDocs.filter(doc => {
      if (doc === 'profilePicture') {
        return employee.profilePicture && employee.profilePicture.trim() !== '';
      }
      return documentMetadata.some(meta => meta.fieldname === doc);
    });

    const uploadedOptional = optionalDocs.filter(doc => 
      documentMetadata.some(meta => meta.fieldname === doc)
    );

    return {
      required: requiredDocs.length,
      uploadedRequired: uploadedRequired.length,
      optional: optionalDocs.length,
      uploadedOptional: uploadedOptional.length,
      total: requiredDocs.length + optionalDocs.length,
      totalUploaded: uploadedRequired.length + uploadedOptional.length,
      percentage: ((uploadedRequired.length + uploadedOptional.length) / (requiredDocs.length + optionalDocs.length) * 100).toFixed(0),
      isComplete: uploadedRequired.length === requiredDocs.length
    };
  };

  // ✅ NEW: File viewer component
  const FileViewer = ({ fileId, label }) => {
    const { handleViewFile } = useFileHandler(fileId);
    
    if (!fileId) {
      return <span className="text-gray-500 text-sm">Not uploaded</span>;
    }
    
    return (
      <button
        onClick={handleViewFile}
        className="text-blue-600 hover:underline text-sm font-medium flex items-center gap-1"
      >
        <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z" />
        </svg>
        View {label}
      </button>
    );
  };

  const renderStep = () => {
    switch (step) {
      case 1:
        return (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <strong>Employee No.:</strong> {employee.employeeId}
            </div>
            <div>
              <strong>User ID:</strong> {employee.userId}
            </div>
            <div>
              <strong>Email:</strong> {employee.email}
            </div>
            {canShowEmergencyToggle() && (
              <div className="col-span-2 flex items-center gap-2">
                <label htmlFor="emergency-leave-toggle" className="text-sm font-medium">
                  Can Apply Emergency Leave
                </label>
                <input
                  id="emergency-leave-toggle"
                  type="checkbox"
                  checked={canApplyEmergencyLeave}
                  onChange={handleEmergencyLeaveToggle}
                  className="h-4 w-4 text-blue-600 focus:ring-blue-500 border-gray-300 rounded"
                />
              </div>
            )}
            {isAdmin && (
              <div className="col-span-2">
                <Button
                  onClick={() => onLockToggle('basicInfo')}
                  className={employee.basicInfoLocked ? 'bg-red-600 hover:bg-red-700' : 'bg-green-600 hover:bg-green-700'}
                >
                  {employee.basicInfoLocked ? 'Unlock Basic Info' : 'Lock Basic Info'}
                </Button>
              </div>
            )}
          </div>
        );
      case 2:
        return (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <strong>Name:</strong> {employee.name || 'N/A'}
            </div>
            <div>
              <strong>Date of Birth:</strong> {formatDate(employee.dateOfBirth)}
            </div>
            <div>
              <strong>Father Name:</strong> {employee.fatherName || 'N/A'}
            </div>
            <div>
              <strong>Mother Name:</strong> {employee.motherName || 'N/A'}
            </div>
            <div>
              <strong>Mobile Number:</strong> {employee.mobileNumber || 'N/A'}
            </div>
            <div>
              <strong>Permanent Address:</strong> {employee.permanentAddress || 'N/A'}
            </div>
            <div>
              <strong>Current Address:</strong> {employee.currentAddress || 'N/A'}
            </div>
            <div>
              <strong>Aadhar Number:</strong> {employee.aadharNumber || 'N/A'}
            </div>
            <div>
              <strong>Blood Group:</strong> {employee.bloodGroup || 'N/A'}
            </div>
            <div>
              <strong>Gender:</strong> {employee.gender || 'N/A'}
            </div>
            <div>
              <strong>Marital Status:</strong> {employee.maritalStatus || 'N/A'}
            </div>
            <div>
              <strong>Spouse Name:</strong> {employee.spouseName || 'N/A'}
            </div>
            <div>
              <strong>Emergency Contact Name:</strong> {employee.emergencyContactName || 'N/A'}
            </div>
            <div>
              <strong>Emergency Contact Number:</strong> {employee.emergencyContactNumber || 'N/A'}
            </div>
            <div>
              <strong>Date of Joining:</strong> {formatDate(employee.dateOfJoining)}
            </div>
            <div>
              <strong>Reporting Manager:</strong> {employee.reportingManager?.name || 'N/A'}
            </div>
            <div>
              <strong>Status:</strong> {employee.status || 'N/A'}
            </div>
            <div>
              <strong>Date of Resigning:</strong> {formatDate(employee.dateOfResigning)}
            </div>
            <div>
              <strong>Employee Type:</strong> {employee.employeeType || 'N/A'}
            </div>
            <div>
              <strong>Probation Period:</strong> {employee.probationPeriod ? `${employee.probationPeriod} months` : 'N/A'}
            </div>
            <div>
              <strong>Confirmation Date:</strong> {formatDate(employee.confirmationDate)}
            </div>
            <div>
              <strong>Service Agreement:</strong> {employee.serviceAgreement ? `${employee.serviceAgreement} months` : 'N/A'}
            </div>
            <div>
              <strong>Referred By:</strong> {employee.referredBy || 'N/A'}
            </div>
            <div>
              <strong>Login Type:</strong> {employee.loginType || 'N/A'}
            </div>
          </div>
        );
      case 3:
        return (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <strong>Designation:</strong> {employee.designation || 'N/A'}
            </div>
            <div>
              <strong>Location:</strong> {employee.location || 'N/A'}
            </div>
            <div>
              <strong>Department:</strong> {employee.department?.name || 'N/A'}
            </div>
            {isAdmin && (
              <div className="col-span-2">
                <Button
                  onClick={() => onLockToggle('position')}
                  className={employee.positionLocked ? 'bg-red-600 hover:bg-red-700' : 'bg-green-600 hover:bg-green-700'}
                >
                  {employee.positionLocked ? 'Unlock Position' : 'Lock Position'}
                </Button>
              </div>
            )}
          </div>
        );
      case 4:
        return (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <strong>PAN Number:</strong> {employee.panNumber || 'N/A'}
            </div>
            <div>
              <strong>PF Number:</strong> {employee.pfNumber || 'N/A'}
            </div>
            <div>
              <strong>UAN Number:</strong> {employee.uanNumber || 'N/A'}
            </div>
            <div>
              <strong>ESI Number:</strong> {employee.esiNumber || 'N/A'}
            </div>
            {isAdmin && (
              <div className="col-span-2">
                <Button
                  onClick={() => onLockToggle('statutory')}
                  className={employee.statutoryLocked ? 'bg-red-600 hover:bg-red-700' : 'bg-green-600 hover:bg-green-700'}
                >
                  {employee.statutoryLocked ? 'Unlock Statutory' : 'Lock Statutory'}
                </Button>
              </div>
            )}
          </div>
        );
      case 5:
        return (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <strong>Payment Type:</strong> {employee.paymentType || 'N/A'}
            </div>
            <div>
              <strong>Bank Name:</strong> {employee.bankDetails?.bankName || 'N/A'}
            </div>
            <div>
              <strong>Bank Branch:</strong> {employee.bankDetails?.bankBranch || 'N/A'}
            </div>
            <div>
              <strong>Account Number:</strong> {employee.bankDetails?.accountNumber || 'N/A'}
            </div>
            <div>
              <strong>IFSC Code:</strong> {employee.bankDetails?.ifscCode || 'N/A'}
            </div>
            <div>
              <strong>CTC (Annual):</strong> {employee.ctc ? `₹${employee.ctc.toLocaleString()}` : 'N/A'}
            </div>
            <div>
              <strong>Basic (Monthly):</strong> {employee.basic ? `₹${employee.basic.toLocaleString()}` : 'N/A'}
            </div>
            <div>
              <strong>In Hand (Monthly):</strong> {employee.inHand ? `₹${employee.inHand.toLocaleString()}` : 'N/A'}
            </div>
            {isAdmin && (
              <div className="col-span-2">
                <Button
                  onClick={() => onLockToggle('payment')}
                  className={employee.paymentLocked ? 'bg-red-600 hover:bg-red-700' : 'bg-green-600 hover:bg-green-700'}
                >
                  {employee.paymentLocked ? 'Unlock Payment' : 'Lock Payment'}
                </Button>
              </div>
            )}
          </div>
        );
      case 6: {
        const completion = getDocumentCompletion();

        return (
          <div className="grid grid-cols-1 gap-6">
            {/* ✅ NEW: Document completion progress */}
            <div className="col-span-1 bg-gradient-to-r from-blue-50 to-indigo-50 p-6 rounded-lg border border-blue-200">
              <div className="flex items-center justify-between mb-4">
                <div>
                  <h3 className="text-lg font-semibold text-gray-800">Document Completion Status</h3>
                  <p className="text-sm text-gray-600">
                    {completion.isComplete ? (
                      <span className="text-green-600 font-medium">✓ All required documents uploaded</span>
                    ) : (
                      <span className="text-amber-600 font-medium">
                        {completion.required - completion.uploadedRequired} required document(s) pending
                      </span>
                    )}
                  </p>
                </div>
                <div className="text-right">
                  <div className="text-3xl font-bold text-blue-600">{completion.percentage}%</div>
                  <div className="text-xs text-gray-500">Complete</div>
                </div>
              </div>

              {/* Progress bar */}
              <div className="w-full bg-blue-200 rounded-full h-3 mb-4">
                <div
                  className="bg-gradient-to-r from-blue-500 to-indigo-600 h-3 rounded-full transition-all duration-500"
                  style={{ width: `${completion.percentage}%` }}
                />
              </div>

              {/* Stats */}
              <div className="grid grid-cols-2 gap-4">
                <div className="bg-white p-3 rounded-lg border border-gray-200">
                  <div className="text-xs text-gray-500 uppercase">Required</div>
                  <div className="text-xl font-bold text-gray-800">
                    {completion.uploadedRequired} / {completion.required}
                  </div>
                </div>
                <div className="bg-white p-3 rounded-lg border border-gray-200">
                  <div className="text-xs text-gray-500 uppercase">Optional</div>
                  <div className="text-xl font-bold text-gray-800">
                    {completion.uploadedOptional} / {completion.optional}
                  </div>
                </div>
              </div>
            </div>

            {/* ✅ NEW: Categorized document list */}
            {loadingDocs ? (
              <div className="col-span-1 text-center py-8">
                <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-600 mx-auto"></div>
                <p className="mt-4 text-gray-600">Loading documents...</p>
              </div>
            ) : (
              <>
                {/* Profile Picture */}
                <div className="col-span-1">
                  <h4 className="font-semibold text-gray-700 mb-3 flex items-center gap-2">
                    <span className="w-2 h-2 rounded-full bg-blue-600"></span>
                    Profile Picture
                  </h4>
                  <div className="bg-white p-4 rounded-lg border border-gray-200">
                    <div className="flex items-center justify-between">
                      <span className="text-sm font-medium">Profile Picture (JPG/JPEG)</span>
                      <div className="flex items-center gap-2">
                        {employee.profilePicture ? (
                          <>
                            <span className="text-green-600 text-xs">✓ Uploaded</span>
                            <FileViewer fileId={employee.profilePicture} label="Image" />
                          </>
                        ) : (
                          <span className="text-red-600 text-xs">✗ Not uploaded</span>
                        )}
                      </div>
                    </div>
                  </div>
                </div>

                {/* Required Documents */}
                <div className="col-span-1">
                  <h4 className="font-semibold text-gray-700 mb-3 flex items-center gap-2">
                    <span className="w-2 h-2 rounded-full bg-red-600"></span>
                    Required Documents *
                  </h4>
                  <div className="space-y-2">
                    {[
                      'tenthTwelfthDocs',
                      'graduationDocs',
                      'panCard',
                      'aadharCard',
                      'bankPassbook',
                      'medicalCertificate',
                      'backgroundVerification'
                    ].map(fieldname => {
                      const meta = documentMetadata.find(m => m.fieldname === fieldname);
                      const isUploaded = !!meta;

                      return (
                        <div key={fieldname} className={`bg-white p-3 rounded-lg border ${isUploaded ? 'border-green-200 bg-green-50' : 'border-red-200 bg-red-50'}`}>
                          <div className="flex items-center justify-between">
                            <span className="text-sm font-medium">{getDocumentLabel(fieldname)}</span>
                            <div className="flex items-center gap-2">
                              {isUploaded ? (
                                <>
                                  <span className="text-green-600 text-xs">✓ Uploaded</span>
                                  <FileViewer fileId={meta.id} label={getDocumentLabel(fieldname)} />
                                </>
                              ) : (
                                <span className="text-red-600 text-xs">✗ Not uploaded</span>
                              )}
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* Optional Documents */}
                <div className="col-span-1">
                  <h4 className="font-semibold text-gray-700 mb-3 flex items-center gap-2">
                    <span className="w-2 h-2 rounded-full bg-gray-400"></span>
                    Optional Documents
                  </h4>
                  <div className="space-y-2">
                    {[
                      'postgraduationDocs',
                      'experienceCertificate',
                      'salarySlips'
                    ].map(fieldname => {
                      const meta = documentMetadata.find(m => m.fieldname === fieldname);
                      const isUploaded = !!meta;

                      return (
                        <div key={fieldname} className={`bg-white p-3 rounded-lg border ${isUploaded ? 'border-green-200 bg-green-50' : 'border-gray-200'}`}>
                          <div className="flex items-center justify-between">
                            <span className="text-sm font-medium">{getDocumentLabel(fieldname)}</span>
                            <div className="flex items-center gap-2">
                              {isUploaded ? (
                                <>
                                  <span className="text-green-600 text-xs">✓ Uploaded</span>
                                  <FileViewer fileId={meta.id} label={getDocumentLabel(fieldname)} />
                                </>
                              ) : (
                                <span className="text-gray-500 text-xs">Not uploaded</span>
                              )}
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </>
            )}

            {isAdmin && (
              <div className="col-span-1 mt-4">
                <Button
                  onClick={() => onLockToggle('documents')}
                  className={employee.documentsLocked ? 'bg-red-600 hover:bg-red-700' : 'bg-green-600 hover:bg-green-700'}
                >
                  {employee.documentsLocked ? 'Unlock Documents' : 'Lock Documents'}
                </Button>
              </div>
            )}
          </div>
        );
      }
      default:
        return null;
    }
  };

  return (
    <Dialog open onOpenChange={onClose}>
      <DialogContent className="max-w-4xl max-h-[90vh] overflow-y-auto">
        <DialogTitle>Employee Details</DialogTitle>
        <DialogDescription>
          View the details of the employee below. Navigate through the steps to see all sections.
        </DialogDescription>
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.5 }}
        >
          <Card className="shadow-lg border">
            <CardContent className="p-6">
              <div className="mb-6">
                <h2 className="text-xl font-semibold">
                  {step === 1 && 'Required Information'}
                  {step === 2 && 'Personal Information'}
                  {step === 3 && 'Position Information'}
                  {step === 4 && 'Statutory Information'}
                  {step === 5 && 'Payment Information'}
                  {step === 6 && 'Documents'}
                </h2>
                <div className="flex justify-between mt-2">
                  {[1, 2, 3, 4, 5, 6].map(s => (
                    <div key={s} className={`h-2 flex-1 mx-0.5 rounded ${s <= step ? 'bg-blue-600' : 'bg-gray-200'}`} />
                  ))}
                </div>
              </div>
              {renderStep()}
              <div className="mt-6 flex justify-between">
                {step > 1 && (
                  <Button
                    type="button"
                    onClick={() => setStep(step - 1)}
                    className="bg-gray-600 hover:bg-gray-700 text-white"
                  >
                    Previous
                  </Button>
                )}
                <div className="flex gap-2 ml-auto">
                  {step < 6 && (
                    <Button
                      type="button"
                      onClick={() => setStep(step + 1)}
                      className="bg-blue-600 hover:bg-blue-700 text-white"
                    >
                      Next
                    </Button>
                  )}
                  <Button
                    type="button"
                    onClick={onClose}
                    className="bg-red-600 hover:bg-red-700 text-white"
                  >
                    Close
                  </Button>
                </div>
              </div>
            </CardContent>
          </Card>
        </motion.div>
      </DialogContent>
    </Dialog>
  );
}

export default EmployeeDetails;

// ===== NOTES FOR EMPLOYEEUPDATEFORM.JSX =====
//
// The EmployeeUpdateForm.jsx already has proper document viewing in step 4
// with the FileViewer component. The current implementation shows:
// 1. "View" button if document exists (using documentMetadata)
// 2. File upload input below each document
// 3. Proper validation and error handling
//
// This is already working correctly as shown in your screenshot 4.
// No changes needed to EmployeeUpdateForm.jsx document section.