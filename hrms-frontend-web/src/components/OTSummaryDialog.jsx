import React, { useState, useEffect } from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from './ui/dialog';
import { Button } from './ui/button';
import { Clock, TrendingUp, Calendar } from 'lucide-react';
import api from '../services/api';

const OTSummaryDialog = ({ open, onClose, employeeId, employeeName, currentMonth }) => {
  const [loading, setLoading] = useState(false);
  const [otData, setOtData] = useState(null);
  const [error, setError] = useState(null);

  useEffect(() => {
    if (open && employeeId) {
      fetchOTSummary();
    }
  }, [open, employeeId, currentMonth]);

  const fetchOTSummary = async () => {
    setLoading(true);
    setError(null);
    try {
      const month = currentMonth || new Date().toISOString().slice(0, 7);
      const res = await api.get(`/attendance/ot-summary/${employeeId}/${month}`);
      setOtData(res.data);
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to fetch OT data');
    } finally {
      setLoading(false);
    }
  };

  const formatDate = (dateStr) => {
    return new Date(dateStr).toLocaleDateString('en-GB', {
      day: '2-digit',
      month: 'short'
    });
  };

  return (
    <Dialog open={open} onOpenChange={onClose}>
      <DialogContent className="max-w-2xl max-h-[80vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Clock className="w-5 h-5 text-blue-600" />
            Overtime Summary - {employeeName}
          </DialogTitle>
        </DialogHeader>

        {loading ? (
          <div className="flex items-center justify-center py-12">
            <div className="w-8 h-8 border-4 border-blue-600 border-t-transparent rounded-full animate-spin" />
          </div>
        ) : error ? (
          <div className="bg-red-50 border border-red-200 rounded-lg p-4 text-red-700">
            {error}
          </div>
        ) : otData ? (
          <>
            {/* Summary Cards */}
            <div className="grid grid-cols-2 gap-4 mb-6">
              <div className="bg-gradient-to-br from-blue-50 to-blue-100 rounded-lg p-4 border border-blue-200">
                <div className="flex items-center gap-2 mb-2">
                  <TrendingUp className="w-5 h-5 text-blue-600" />
                  <span className="text-sm text-blue-700 font-medium">Total OT Hours</span>
                </div>
                <p className="text-3xl font-bold text-blue-900">{otData.totalOtHours}h</p>
                <p className="text-xs text-blue-600 mt-1">
                  {otData.totalOtMinutes} minutes total
                </p>
              </div>

              <div className="bg-gradient-to-br from-green-50 to-green-100 rounded-lg p-4 border border-green-200">
                <div className="flex items-center gap-2 mb-2">
                  <Calendar className="w-5 h-5 text-green-600" />
                  <span className="text-sm text-green-700 font-medium">Working Days</span>
                </div>
                <p className="text-3xl font-bold text-green-900">{otData.dailyOt.length}</p>
                <p className="text-xs text-green-600 mt-1">
                  {otData.dailyOt.filter(d => d.otMinutes > 0).length} days with OT
                </p>
              </div>
            </div>

            {/* Daily OT Breakdown */}
            <div>
              <h3 className="font-semibold text-gray-900 mb-3">Daily OT Breakdown</h3>
              <div className="space-y-2 max-h-96 overflow-y-auto">
                {otData.dailyOt.map((day, idx) => (
                  <div
                    key={idx}
                    className={`flex items-center justify-between p-3 rounded-lg border ${
                      day.otMinutes > 0
                        ? 'bg-blue-50 border-blue-200'
                        : 'bg-gray-50 border-gray-200'
                    }`}
                  >
                    <div className="flex-1">
                      <div className="flex items-center gap-2">
                        <span className="font-medium text-gray-900">
                          {formatDate(day.date)}
                        </span>
                        <span className="text-xs px-2 py-0.5 rounded-full bg-gray-200 text-gray-700">
                          {day.shift.split(' ')[0]}
                        </span>
                      </div>
                      <div className="text-xs text-gray-600 mt-1">
                        {day.timeIn} → {day.timeOut}
                      </div>
                    </div>
                    
                    <div className="text-right">
                      {day.otMinutes > 0 ? (
                        <>
                          <div className="font-bold text-blue-600">
                            +{day.otHours}h
                          </div>
                          <div className="text-xs text-blue-500">
                            {day.otMinutes} mins
                          </div>
                        </>
                      ) : (
                        <span className="text-gray-400 text-sm">No OT</span>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {!otData.isOtEligible && (
              <div className="bg-yellow-50 border border-yellow-200 rounded-lg p-3 text-sm text-yellow-800 mt-4">
                ⚠️ This employee is not eligible for overtime compensation
              </div>
            )}
          </>
        ) : null}

        <div className="flex justify-end pt-4 border-t">
          <Button onClick={onClose}>Close</Button>
        </div>
      </DialogContent>
    </Dialog>
  );
};

export default OTSummaryDialog;