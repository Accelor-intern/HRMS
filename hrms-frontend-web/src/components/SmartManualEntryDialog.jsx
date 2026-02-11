import React, { useState, useEffect } from 'react';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from '../components/ui/dialog';
import { Button } from '../components/ui/button';
import { Label } from '../components/ui/label';
import { Input } from '../components/ui/input';
import { AlertCircle, Clock, History } from 'lucide-react';

/**
 * ✅ ENHANCED: Now supports HH:MM:SS format and edit history
 * 
 * Usage:
 * - Add missing punch: Pass record with missing timeIn/timeOut
 * - Edit existing punch: Set isEditMode={true}
 */
const SmartManualEntryDialog = ({ 
  open, 
  onClose, 
  onSubmit, 
  loading, 
  prefilledData,
  isEditMode = false // NEW: Flag for edit vs add mode
}) => {
  const [formData, setFormData] = useState({
    employeeId: '',
    logDate: '',
    timeIn: '',
    timeOut: '',
    remarks: '',
    attendanceId: null
  });
  
  const [showHistory, setShowHistory] = useState(false);

  useEffect(() => {
    if (open && prefilledData) {
      setFormData({
        employeeId: prefilledData.employeeId || '',
        logDate: prefilledData.logDate ? new Date(prefilledData.logDate).toISOString().split('T')[0] : '',
        timeIn: formatTimeWithSeconds(prefilledData.timeIn) || '',
        timeOut: formatTimeWithSeconds(prefilledData.timeOut) || '',
        remarks: '',
        attendanceId: prefilledData._id || null
      });
    } else if (!open) {
      // Reset form when dialog closes
      setFormData({
        employeeId: '',
        logDate: '',
        timeIn: '',
        timeOut: '',
        remarks: '',
        attendanceId: null
      });
      setShowHistory(false);
    }
  }, [open, prefilledData]);

  /**
   * ✅ Convert HH:MM to HH:MM:SS (add :00 if seconds missing)
   */
  const formatTimeWithSeconds = (time) => {
    if (!time) return '';
    const parts = time.split(':');
    if (parts.length === 2) {
      return `${time}:00`; // Add seconds
    }
    return time; // Already has seconds
  };

  /**
   * ✅ Validate HH:MM:SS format
   */
  const isValidTimeFormat = (time) => {
    if (!time) return true; // Empty is valid (optional field)
    const regex = /^([0-1][0-9]|2[0-3]):([0-5][0-9]):([0-5][0-9])$/;
    return regex.test(time);
  };

  const handleChange = (field, value) => {
    setFormData(prev => ({ ...prev, [field]: value }));
  };

  const handleTimeChange = (field, value) => {
    // Auto-format: if user types HH:MM, add :00
    if (value.length === 5 && value.split(':').length === 2) {
      value = `${value}:00`;
    }
    setFormData(prev => ({ ...prev, [field]: value }));
  };

  const handleSubmit = () => {
    // Validation
    if (isEditMode) {
      // Edit mode: at least one time field required
      if (!formData.timeIn && !formData.timeOut) {
        alert('❌ At least one time field is required for editing');
        return;
      }
    } else {
      // Add mode: check which punch is missing
      const hasMissingPunch = !prefilledData?.timeIn || !prefilledData?.timeOut;
      if (!hasMissingPunch) {
        alert('❌ This record already has both punch times. Use Edit mode instead.');
        return;
      }
    }

    // Validate time format
    if (formData.timeIn && !isValidTimeFormat(formData.timeIn)) {
      alert('❌ Invalid Time In format. Use HH:MM:SS (e.g., 09:23:00)');
      return;
    }
    if (formData.timeOut && !isValidTimeFormat(formData.timeOut)) {
      alert('❌ Invalid Time Out format. Use HH:MM:SS (e.g., 17:30:00)');
      return;
    }

    onSubmit(formData, isEditMode);
  };

  return (
    <Dialog open={open} onOpenChange={onClose}>
      <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Clock className="w-5 h-5 text-blue-600" />
            {isEditMode ? 'Edit Punch Times' : 'Add Missing Punch'}
          </DialogTitle>
        </DialogHeader>

        {/* Employee Info */}
        {prefilledData && (
          <div className="bg-blue-50 border border-blue-200 rounded-lg p-4 mb-4">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-full bg-blue-600 flex items-center justify-center text-white font-bold">
                {prefilledData.name?.charAt(0).toUpperCase()}
              </div>
              <div className="flex-1">
                <h3 className="font-semibold text-gray-900">{prefilledData.name}</h3>
                <p className="text-sm text-gray-600">Employee ID: {prefilledData.employeeId}</p>
                <p className="text-sm text-gray-600">
                  Date: {new Date(prefilledData.logDate).toLocaleDateString('en-GB')}
                </p>
                <p className="text-sm text-gray-600">
                  Current Status: <span className="font-medium">{prefilledData.status}</span>
                </p>
              </div>
            </div>
          </div>
        )}

        {/* Current Values */}
        {isEditMode && (
          <div className="bg-yellow-50 border border-yellow-200 rounded-lg p-3 mb-4">
            <p className="text-sm font-medium text-yellow-900 mb-2">📌 Current Values:</p>
            <div className="grid grid-cols-2 gap-2 text-sm">
              <div>
                <span className="text-gray-600">Time In:</span>{' '}
                <span className="font-medium">{formatTimeWithSeconds(prefilledData?.timeIn) || 'Not set'}</span>
              </div>
              <div>
                <span className="text-gray-600">Time Out:</span>{' '}
                <span className="font-medium">{formatTimeWithSeconds(prefilledData?.timeOut) || 'Not set'}</span>
              </div>
            </div>
          </div>
        )}

        {/* Time Input Fields */}
        <div className="space-y-4">
          <div>
            <Label htmlFor="timeIn" className="flex items-center gap-2">
              Time In (HH:MM:SS)
              {!isEditMode && !prefilledData?.timeIn && (
                <span className="text-red-600 text-xs">* Missing</span>
              )}
            </Label>
            <Input
              id="timeIn"
              type="text"
              placeholder="e.g., 09:23:00"
              value={formData.timeIn}
              onChange={(e) => handleTimeChange('timeIn', e.target.value)}
              disabled={loading || (!isEditMode && prefilledData?.timeIn)}
              className="mt-1"
            />
            <p className="text-xs text-gray-500 mt-1">
              💡 Format: HH:MM:SS (24-hour). Type HH:MM and :00 will be added automatically.
            </p>
          </div>

          <div>
            <Label htmlFor="timeOut" className="flex items-center gap-2">
              Time Out (HH:MM:SS)
              {!isEditMode && !prefilledData?.timeOut && (
                <span className="text-red-600 text-xs">* Missing</span>
              )}
            </Label>
            <Input
              id="timeOut"
              type="text"
              placeholder="e.g., 17:30:00"
              value={formData.timeOut}
              onChange={(e) => handleTimeChange('timeOut', e.target.value)}
              disabled={loading || (!isEditMode && prefilledData?.timeOut)}
              className="mt-1"
            />
            <p className="text-xs text-gray-500 mt-1">
              💡 Format: HH:MM:SS (24-hour). Type HH:MM and :00 will be added automatically.
            </p>
          </div>

          <div>
            <Label htmlFor="remarks">
              HR Remarks (Optional)
            </Label>
            <Input
              id="remarks"
              placeholder="Reason for manual punch addition/edit..."
              value={formData.remarks}
              onChange={(e) => handleChange('remarks', e.target.value)}
              disabled={loading}
              className="mt-1"
            />
          </div>
        </div>

        {/* Edit History */}
        {isEditMode && prefilledData?.editHistory && prefilledData.editHistory.length > 0 && (
          <div className="mt-4">
            <button
              onClick={() => setShowHistory(!showHistory)}
              className="flex items-center gap-2 text-sm text-blue-600 hover:text-blue-800"
            >
              <History className="w-4 h-4" />
              {showHistory ? 'Hide' : 'Show'} Edit History ({prefilledData.editHistory.length})
            </button>
            
            {showHistory && (
              <div className="mt-2 bg-gray-50 border border-gray-200 rounded-lg p-3 max-h-48 overflow-y-auto">
                <div className="space-y-2">
                  {prefilledData.editHistory.map((edit, idx) => (
                    <div key={idx} className="text-xs border-b border-gray-200 pb-2 last:border-0">
                      <div className="flex items-center justify-between mb-1">
                        <span className="font-medium text-gray-900">
                          {edit.field === 'timeIn' ? '🔵 Time In' : '🔴 Time Out'}
                        </span>
                        <span className="text-gray-500">
                          {new Date(edit.editedAt).toLocaleString('en-GB')}
                        </span>
                      </div>
                      <div className="text-gray-700">
                        <span className="line-through text-red-600">{edit.oldValue || 'Not set'}</span>
                        {' → '}
                        <span className="text-green-600 font-medium">{edit.newValue}</span>
                      </div>
                      <div className="text-gray-600 mt-1">
                        By: {edit.editedBy}
                        {edit.reason && <> • {edit.reason}</>}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        {/* Info Box */}
        <div className="bg-blue-50 border border-blue-200 rounded-lg p-3">
          <div className="flex gap-2">
            <AlertCircle className="w-5 h-5 text-blue-600 flex-shrink-0 mt-0.5" />
            <div className="text-sm text-blue-900 space-y-1">
              <p className="font-medium">Note:</p>
              {isEditMode ? (
                <>
                  <p>• You can edit one or both punch times</p>
                  <p>• All changes will be tracked in edit history</p>
                  <p>• Status will auto-recalculate after editing</p>
                </>
              ) : (
                <>
                  <p>• Only missing punch time will be added</p>
                  <p>• Status will auto-recalculate</p>
                  <p>• Record will be marked as "Manual Entry"</p>
                </>
              )}
              <p>• Format: HH:MM:SS (24-hour clock)</p>
            </div>
          </div>
        </div>

        <DialogFooter className="flex gap-2">
          <Button
            onClick={onClose}
            className="bg-gray-100 text-gray-700 hover:bg-gray-200"
            disabled={loading}
          >
            Cancel
          </Button>
          <Button
            onClick={handleSubmit}
            className="bg-blue-600 text-white hover:bg-blue-700"
            disabled={loading}
          >
            {loading ? (
              <>
                <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin mr-2" />
                Processing...
              </>
            ) : isEditMode ? (
              'Save Changes'
            ) : (
              'Add Missing Punch'
            )}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};

export default SmartManualEntryDialog;