import React, { useState, useEffect } from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from './ui/dialog';
import { Button } from './ui/button';
import { Input } from './ui/input';
import { Label } from './ui/label';
import { Textarea } from './ui/textarea';
import { AlertCircle, Clock, User } from 'lucide-react';

const SmartManualEntryDialog = ({ open, onClose, onSubmit, loading, prefilledData }) => {
  const [formData, setFormData] = useState({
    employeeId: '',
    logDate: '',
    timeIn: '',
    timeOut: '',
    remarks: ''
  });
  
  const [errors, setErrors] = useState({});

  // ✅ Pre-fill form when dialog opens with existing record data
  useEffect(() => {
    if (prefilledData) {
      setFormData({
        employeeId: prefilledData.employeeId || '',
        logDate: prefilledData.logDate ? new Date(prefilledData.logDate).toISOString().split('T')[0] : '',
        timeIn: prefilledData.timeIn || '',
        timeOut: prefilledData.timeOut || '',
        remarks: ''
      });
    } else {
      setFormData({
        employeeId: '',
        logDate: new Date().toISOString().split('T')[0],
        timeIn: '',
        timeOut: '',
        remarks: ''
      });
    }
  }, [prefilledData, open]);

  const handleChange = (field, value) => {
    setFormData(prev => ({ ...prev, [field]: value }));
    if (errors[field]) {
      setErrors(prev => ({ ...prev, [field]: '' }));
    }
  };

  const validate = () => {
    const newErrors = {};
    
    // Only validate missing punch
    const needsTimeIn = prefilledData && !prefilledData.timeIn;
    const needsTimeOut = prefilledData && !prefilledData.timeOut;
    
    if (needsTimeIn && !formData.timeIn) {
      newErrors.timeIn = 'Time In is required (missing from original record)';
    }
    
    if (needsTimeOut && !formData.timeOut) {
      newErrors.timeOut = 'Time Out is required (missing from original record)';
    }
    
    // Validate time format
    const timeRegex = /^([01]\d|2[0-3]):([0-5]\d)$/;
    if (formData.timeIn && !timeRegex.test(formData.timeIn)) {
      newErrors.timeIn = 'Invalid time format (HH:MM)';
    }
    if (formData.timeOut && !timeRegex.test(formData.timeOut)) {
      newErrors.timeOut = 'Invalid time format (HH:MM)';
    }
    
    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  };

  const handleSubmit = () => {
    if (validate()) {
      // ✅ Only send the missing punch data
      const updateData = {
        attendanceId: prefilledData?._id,
        employeeId: formData.employeeId,
        logDate: formData.logDate,
        timeIn: formData.timeIn || prefilledData?.timeIn,
        timeOut: formData.timeOut || prefilledData?.timeOut,
        remarks: formData.remarks
      };
      
      onSubmit(updateData);
      
      // Reset form
      setFormData({
        employeeId: '',
        logDate: new Date().toISOString().split('T')[0],
        timeIn: '',
        timeOut: '',
        remarks: ''
      });
    }
  };

  const needsTimeIn = prefilledData && !prefilledData.timeIn;
  const needsTimeOut = prefilledData && !prefilledData.timeOut;

  return (
    <Dialog open={open} onOpenChange={onClose}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Clock className="w-5 h-5 text-blue-600" />
            {prefilledData ? 'Add Missing Punch' : 'Manual Attendance Entry'}
          </DialogTitle>
        </DialogHeader>

        <div className="space-y-4 py-4">
          {/* Show employee info if prefilled */}
          {prefilledData && (
            <div className="bg-blue-50 border border-blue-200 rounded-lg p-3">
              <div className="flex items-center gap-2 mb-2">
                <User className="w-4 h-4 text-blue-600" />
                <span className="font-semibold text-blue-900">{prefilledData.name}</span>
              </div>
              <div className="text-xs text-blue-700 space-y-1">
                <p>Employee ID: {prefilledData.employeeId}</p>
                <p>Date: {new Date(prefilledData.logDate).toLocaleDateString('en-GB')}</p>
                <p>Current Status: {prefilledData.status}</p>
              </div>
            </div>
          )}

          {/* Employee ID - Only editable if NOT prefilled */}
          {!prefilledData && (
            <div>
              <Label htmlFor="employeeId" className="flex items-center gap-2">
                <User className="w-4 h-4" />
                Employee ID *
              </Label>
              <Input
                id="employeeId"
                value={formData.employeeId}
                onChange={(e) => handleChange('employeeId', e.target.value)}
                placeholder="e.g., 24001"
                className={errors.employeeId ? 'border-red-500' : ''}
              />
              {errors.employeeId && (
                <p className="text-xs text-red-600 mt-1 flex items-center gap-1">
                  <AlertCircle className="w-3 h-3" />
                  {errors.employeeId}
                </p>
              )}
            </div>
          )}

          {/* Log Date - Only editable if NOT prefilled */}
          {!prefilledData && (
            <div>
              <Label htmlFor="logDate">Date *</Label>
              <Input
                id="logDate"
                type="date"
                value={formData.logDate}
                onChange={(e) => handleChange('logDate', e.target.value)}
                max={new Date().toISOString().split('T')[0]}
                className={errors.logDate ? 'border-red-500' : ''}
              />
              {errors.logDate && (
                <p className="text-xs text-red-600 mt-1">{errors.logDate}</p>
              )}
            </div>
          )}

          {/* Time In - Only show if missing OR creating new */}
          {(!prefilledData || needsTimeIn) && (
            <div>
              <Label htmlFor="timeIn" className="flex items-center gap-2">
                Time In (HH:MM) {needsTimeIn && <span className="text-red-500">* Missing</span>}
              </Label>
              <Input
                id="timeIn"
                type="time"
                value={formData.timeIn}
                onChange={(e) => handleChange('timeIn', e.target.value)}
                className={errors.timeIn ? 'border-red-500' : 'border-orange-300'}
              />
              {errors.timeIn && (
                <p className="text-xs text-red-600 mt-1">{errors.timeIn}</p>
              )}
            </div>
          )}

          {/* Time Out - Only show if missing OR creating new */}
          {(!prefilledData || needsTimeOut) && (
            <div>
              <Label htmlFor="timeOut" className="flex items-center gap-2">
                Time Out (HH:MM) {needsTimeOut && <span className="text-red-500">* Missing</span>}
              </Label>
              <Input
                id="timeOut"
                type="time"
                value={formData.timeOut}
                onChange={(e) => handleChange('timeOut', e.target.value)}
                className={errors.timeOut ? 'border-red-500' : 'border-orange-300'}
              />
              {errors.timeOut && (
                <p className="text-xs text-red-600 mt-1">{errors.timeOut}</p>
              )}
            </div>
          )}

          {/* HR Remarks */}
          <div>
            <Label htmlFor="remarks">HR Remarks (Optional)</Label>
            <Textarea
              id="remarks"
              value={formData.remarks}
              onChange={(e) => handleChange('remarks', e.target.value)}
              placeholder="Reason for manual punch addition..."
              rows={3}
            />
          </div>

          {/* Info Box */}
          <div className="bg-blue-50 border border-blue-200 rounded-lg p-3 text-sm">
            <p className="text-blue-800 font-medium mb-1">ℹ️ Note:</p>
            <ul className="text-blue-700 space-y-1 text-xs">
              {prefilledData ? (
                <>
                  <li>• Only missing punch time will be added</li>
                  <li>• Status will auto-recalculate</li>
                  <li>• Record will be marked as "Manual Entry"</li>
                </>
              ) : (
                <>
                  <li>• New record will be created</li>
                  <li>• Status will auto-calculate based on timings</li>
                  <li>• At least one punch time is required</li>
                </>
              )}
            </ul>
          </div>
        </div>

        <DialogFooter>
          <Button
            onClick={onClose}
            variant="outline"
            disabled={loading}
          >
            Cancel
          </Button>
          <Button
            onClick={handleSubmit}
            className="bg-blue-600 hover:bg-blue-700 text-white"
            disabled={loading}
          >
            {loading ? (
              <>
                <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin mr-2" />
                Saving...
            
              </>
            ) : (
              prefilledData ? 'Add Missing Punch' : 'Create Entry'
            )}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};

export default SmartManualEntryDialog;