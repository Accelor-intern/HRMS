import React from 'react';
import { AlertCircle, Clock, CheckCircle, XCircle } from 'lucide-react';

const EnhancedStatusBadge = ({ status, shortLeaveMinutes, halfDayType, isManualEntry }) => {
  const getStatusConfig = () => {
    // Half Day - Yellow
    if (halfDayType || status.includes('Half Day')) {
      return {
        bg: 'bg-yellow-100',
        text: 'text-yellow-800',
        border: 'border-yellow-300',
        icon: <AlertCircle className="w-3 h-3" />
      };
    }

    // Short Leave - Pink/Rose
    if (shortLeaveMinutes > 0 || status.includes('Short Leave')) {
      return {
        bg: 'bg-pink-100',
        text: 'text-pink-800',
        border: 'border-pink-300',
        icon: <Clock className="w-3 h-3" />
      };
    }

    // Late Arrival - Orange
    if (status.includes('Late Arrival')) {
      return {
        bg: 'bg-orange-100',
        text: 'text-orange-800',
        border: 'border-orange-300',
        icon: <AlertCircle className="w-3 h-3" />
      };
    }

    // AWI / Absent - Red
    if (status.includes('AWI') || status.includes('Absent')) {
      return {
        bg: 'bg-red-100',
        text: 'text-red-800',
        border: 'border-red-300',
        icon: <XCircle className="w-3 h-3" />
      };
    }

    // Allowed - Green
    if (status.includes('Allowed')) {
      return {
        bg: 'bg-green-100',
        text: 'text-green-800',
        border: 'border-green-300',
        icon: <CheckCircle className="w-3 h-3" />
      };
    }

    // Denied - Red
    if (status.includes('Denied')) {
      return {
        bg: 'bg-red-100',
        text: 'text-red-800',
        border: 'border-red-300',
        icon: <XCircle className="w-3 h-3" />
      };
    }

    // Pending - Yellow
    if (status.includes('Pending')) {
      return {
        bg: 'bg-yellow-100',
        text: 'text-yellow-800',
        border: 'border-yellow-300',
        icon: <Clock className="w-3 h-3" />
      };
    }

    // Present - Green
    if (status.includes('Present')) {
      return {
        bg: 'bg-green-100',
        text: 'text-green-800',
        border: 'border-green-300',
        icon: <CheckCircle className="w-3 h-3" />
      };
    }

    // Default - Gray
    return {
      bg: 'bg-gray-100',
      text: 'text-gray-800',
      border: 'border-gray-300',
      icon: null
    };
  };

  const config = getStatusConfig();

  const formatShortLeave = (minutes) => {
    if (!minutes) return '';
    const hours = Math.floor(minutes / 60);
    const mins = minutes % 60;
    return hours > 0 ? `${hours}h ${mins}m` : `${mins}m`;
  };

  return (
    <div className="flex flex-col gap-1">
      {/* Main Status Badge */}
      <span
        className={`inline-flex items-center gap-1 px-2 py-1 text-xs font-medium rounded-full border ${config.bg} ${config.text} ${config.border}`}
      >
        {config.icon}
        {status}
      </span>

      {/* Short Leave Indicator */}
      {shortLeaveMinutes > 0 && (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 text-[10px] font-medium rounded-full bg-pink-50 text-pink-700 border border-pink-200">
          <Clock className="w-2.5 h-2.5" />
          SL: {formatShortLeave(shortLeaveMinutes)}
        </span>
      )}

      {/* Half Day Type */}
      {halfDayType && (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 text-[10px] font-medium rounded-full bg-yellow-50 text-yellow-700 border border-yellow-200">
          {halfDayType}
        </span>
      )}

      {/* Manual Entry Badge */}
      {isManualEntry && (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 text-[10px] font-medium rounded-full bg-purple-50 text-purple-700 border border-purple-200">
          ✍️ Manual Entry
        </span>
      )}
    </div>
  );
};

export default EnhancedStatusBadge;