// Create this file: src/components/DepartmentLeaderboard.jsx

import React, { useState, useEffect } from 'react';
import { Card, CardContent } from './ui/card';
import { Trophy, TrendingUp, Clock, Award, ChevronRight, Star, Zap } from 'lucide-react';
import api from '../services/api';

const DepartmentLeaderboard = ({ userDepartment, employeeId }) => {
  const [leaderboardData, setLeaderboardData] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [expandedDept, setExpandedDept] = useState(null);

  useEffect(() => {
    fetchLeaderboardData();
  }, []);

  const fetchLeaderboardData = async () => {
    try {
      setLoading(true);
      console.log('Fetching leaderboard data...');
      const response = await api.get('/dashboard/department-leaderboard');
      console.log('Leaderboard response:', response.data);
      setLeaderboardData(response.data || []);
      setError(null);
    } catch (err) {
      console.error('Error fetching leaderboard:', err);
      setError('Unable to load leaderboard data');
    } finally {
      setLoading(false);
    }
  };

  const getBadgeColor = (badge) => {
    switch(badge) {
      case 'gold': return 'from-yellow-400 to-yellow-600';
      case 'silver': return 'from-gray-300 to-gray-500';
      case 'bronze': return 'from-orange-400 to-orange-600';
      default: return 'from-blue-400 to-blue-600';
    }
  };

  const getBadgeIcon = (badge) => {
    switch(badge) {
      case 'gold': return '🥇';
      case 'silver': return '🥈';
      case 'bronze': return '🥉';
      default: return null;
    }
  };

  const getScoreColor = (score) => {
    if (score >= 90) return 'text-green-600 bg-green-50';
    if (score >= 80) return 'text-blue-600 bg-blue-50';
    if (score >= 70) return 'text-yellow-600 bg-yellow-50';
    return 'text-orange-600 bg-orange-50';
  };

  const getRankBgColor = (rank) => {
    if (rank === 1) return 'bg-gradient-to-br from-yellow-50 to-yellow-100 border-yellow-300';
    if (rank === 2) return 'bg-gradient-to-br from-gray-50 to-gray-100 border-gray-300';
    if (rank === 3) return 'bg-gradient-to-br from-orange-50 to-orange-100 border-orange-300';
    return 'bg-white border-gray-200';
  };

  if (loading) {
    return (
      <Card className="border-0 shadow-xl bg-white/80 backdrop-blur-sm">
        <CardContent className="flex flex-col items-center justify-center py-12">
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-600 mb-4"></div>
          <p className="text-gray-600">Loading leaderboard...</p>
        </CardContent>
      </Card>
    );
  }

  if (error) {
    return (
      <Card className="border-0 shadow-xl bg-red-50">
        <CardContent className="p-6 text-center">
          <p className="text-red-600 mb-4">{error}</p>
          <button 
            onClick={fetchLeaderboardData}
            className="px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors"
          >
            Retry
          </button>
        </CardContent>
      </Card>
    );
  }

  if (leaderboardData.length === 0) {
    return (
      <Card className="border-0 shadow-xl bg-white/80 backdrop-blur-sm">
        <CardContent className="p-6 text-center">
          <Trophy className="h-12 w-12 text-gray-400 mx-auto mb-4" />
          <p className="text-gray-600 text-lg font-medium">No leaderboard data available</p>
          <p className="text-gray-500 text-sm mt-2">Check back later for department rankings</p>
        </CardContent>
      </Card>
    );
  }

  const userDeptData = leaderboardData.find(d => d.department === userDepartment);

  return (
    <div className="space-y-6">
      {/* Header Section */}
      <div className="text-center space-y-3">
        <div className="flex items-center justify-center gap-3">
          <Trophy className="h-8 w-8 text-yellow-500" />
          <h2 className="text-3xl font-bold bg-gradient-to-r from-blue-600 to-purple-600 bg-clip-text text-transparent">
            Department Performance Leaderboard
          </h2>
          <Trophy className="h-8 w-8 text-yellow-500" />
        </div>
        <p className="text-gray-600 text-sm max-w-2xl mx-auto">
          Daily punctuality scorecard based on on-time arrivals. Your department's performance matters! 🚀
        </p>
      </div>

      {/* Your Department Highlight */}
      {userDeptData && (
        <Card className="border-2 border-blue-500 shadow-lg bg-gradient-to-br from-blue-50 to-indigo-50">
          <CardContent className="p-6">
            <div className="flex items-center justify-between flex-wrap gap-4">
              <div className="flex items-center gap-4">
                <div className="bg-blue-600 text-white rounded-full w-16 h-16 flex items-center justify-center text-2xl font-bold shadow-lg">
                  #{userDeptData.rank}
                </div>
                <div>
                  <p className="text-sm text-gray-600 font-medium">Your Department</p>
                  <h3 className="text-2xl font-bold text-gray-800">{userDeptData.department}</h3>
                </div>
              </div>
              <div className="text-right">
                <p className="text-sm text-gray-600 font-medium">Performance Score</p>
                <div className="flex items-center gap-2">
                  <span className="text-4xl font-bold text-blue-600">{userDeptData.score}%</span>
                  {userDeptData.trend === 'up' ? (
                    <TrendingUp className="h-6 w-6 text-green-500" />
                  ) : (
                    <TrendingUp className="h-6 w-6 text-red-500 transform rotate-180" />
                  )}
                </div>
              </div>
            </div>
            <div className="mt-4 grid grid-cols-3 gap-4">
              <div className="bg-white rounded-lg p-3 text-center">
                <p className="text-xs text-gray-600">On Time</p>
                <p className="text-lg font-bold text-green-600">{userDeptData.onTimeCount}/{userDeptData.totalEmployees}</p>
              </div>
              <div className="bg-white rounded-lg p-3 text-center">
                <p className="text-xs text-gray-600">0-5 min late</p>
                <p className="text-lg font-bold text-yellow-600">{userDeptData.lateBreakdown['0-5min']}</p>
              </div>
              <div className="bg-white rounded-lg p-3 text-center">
                <p className="text-xs text-gray-600">6-10 min late</p>
                <p className="text-lg font-bold text-orange-600">{userDeptData.lateBreakdown['6-10min']}</p>
              </div>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Scoring System Info */}
      <Card className="bg-gradient-to-r from-purple-50 to-pink-50 border-purple-200">
        <CardContent className="p-4">
          <div className="flex items-start gap-3">
            <Star className="h-5 w-5 text-purple-600 mt-0.5 flex-shrink-0" />
            <div className="flex-1">
              <h4 className="font-semibold text-gray-800 mb-2">Point System</h4>
              <div className="grid grid-cols-2 md:grid-cols-4 gap-3 text-sm">
                <div className="flex items-center gap-2">
                  <span className="text-2xl">⏰</span>
                  <div>
                    <p className="font-semibold text-green-700">On Time: 1.0 pt</p>
                    <p className="text-xs text-gray-600">Before shift start</p>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <span className="text-2xl">🟡</span>
                  <div>
                    <p className="font-semibold text-yellow-700">0-5 min: 0.5 pt</p>
                    <p className="text-xs text-gray-600">Slightly late</p>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <span className="text-2xl">🟠</span>
                  <div>
                    <p className="font-semibold text-orange-700">6-10 min: 0.25 pt</p>
                    <p className="text-xs text-gray-600">More late</p>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <span className="text-2xl">🔴</span>
                  <div>
                    <p className="font-semibold text-red-700">&gt;10 min: 0 pt</p>
                    <p className="text-xs text-gray-600">Too late</p>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Leaderboard Rankings */}
      <div className="space-y-3">
        {leaderboardData.map((dept) => {
          const isExpanded = expandedDept === dept.department;
          const isUserDept = dept.department === userDepartment;
          
          return (
            <Card 
              key={dept.department}
              className={`transition-all duration-300 hover:shadow-xl cursor-pointer border-2 ${getRankBgColor(dept.rank)} ${
                isUserDept ? 'ring-2 ring-blue-400' : ''
              }`}
              onClick={() => setExpandedDept(isExpanded ? null : dept.department)}
            >
              <CardContent className="p-5">
                <div className="flex items-center justify-between flex-wrap gap-4">
                  {/* Left: Rank & Department */}
                  <div className="flex items-center gap-4 flex-1 min-w-0">
                    <div className="relative flex-shrink-0">
                      <div className={`w-14 h-14 rounded-full flex items-center justify-center font-bold text-xl text-white bg-gradient-to-br ${getBadgeColor(dept.badge)} shadow-lg`}>
                        #{dept.rank}
                      </div>
                      {dept.badge && (
                        <div className="absolute -top-1 -right-1 text-2xl">
                          {getBadgeIcon(dept.badge)}
                        </div>
                      )}
                    </div>
                    
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2">
                        <h3 className="text-xl font-bold text-gray-800 truncate">{dept.department}</h3>
                        {dept.rank === 1 && <Zap className="h-5 w-5 text-yellow-500 flex-shrink-0" />}
                      </div>
                      <div className="flex items-center gap-3 mt-1 flex-wrap">
                        <span className="text-sm text-gray-600">
                          {dept.onTimeCount} / {dept.totalEmployees} on time
                        </span>
                        <span className="text-xs px-2 py-1 bg-white rounded-full text-gray-700 font-medium">
                          {dept.punctualityRate}% punctual
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Right: Score & Trend */}
                  <div className="flex items-center gap-4">
                    <div className="text-right">
                      <span className={`text-3xl font-bold px-4 py-2 rounded-lg ${getScoreColor(dept.score)}`}>
                        {dept.score}%
                      </span>
                    </div>
                    
                    <ChevronRight className={`h-6 w-6 text-gray-400 transition-transform flex-shrink-0 ${isExpanded ? 'rotate-90' : ''}`} />
                  </div>
                </div>

                {/* Expanded Details */}
                {isExpanded && (
                  <div className="mt-4 pt-4 border-t border-gray-200 grid grid-cols-1 md:grid-cols-3 gap-4">
                    <div className="bg-white rounded-lg p-3 text-center shadow-sm">
                      <div className="flex items-center justify-center gap-2 mb-1">
                        <Clock className="h-4 w-4 text-green-600" />
                        <p className="text-xs font-medium text-gray-600">On Time (1.0 pt)</p>
                      </div>
                      <p className="text-2xl font-bold text-green-600">{dept.onTimeCount}</p>
                      <p className="text-xs text-gray-500">{((dept.onTimeCount / dept.totalEmployees) * 100).toFixed(1)}%</p>
                    </div>
                    
                    <div className="bg-white rounded-lg p-3 text-center shadow-sm">
                      <div className="flex items-center justify-center gap-2 mb-1">
                        <Clock className="h-4 w-4 text-yellow-600" />
                        <p className="text-xs font-medium text-gray-600">0-5 min (0.5 pt)</p>
                      </div>
                      <p className="text-2xl font-bold text-yellow-600">{dept.lateBreakdown['0-5min']}</p>
                      <p className="text-xs text-gray-500">{((dept.lateBreakdown['0-5min'] / dept.totalEmployees) * 100).toFixed(1)}%</p>
                    </div>
                    
                    <div className="bg-white rounded-lg p-3 text-center shadow-sm">
                      <div className="flex items-center justify-center gap-2 mb-1">
                        <Clock className="h-4 w-4 text-orange-600" />
                        <p className="text-xs font-medium text-gray-600">6-10 min (0.25 pt)</p>
                      </div>
                      <p className="text-2xl font-bold text-orange-600">{dept.lateBreakdown['6-10min']}</p>
                      <p className="text-xs text-gray-500">{((dept.lateBreakdown['6-10min'] / dept.totalEmployees) * 100).toFixed(1)}%</p>
                    </div>
                  </div>
                )}
              </CardContent>
            </Card>
          );
        })}
      </div>

      {/* Motivational Footer */}
      <Card className="bg-gradient-to-r from-indigo-500 to-purple-600 text-white border-0 shadow-xl">
        <CardContent className="p-6 text-center">
          <Award className="h-12 w-12 mx-auto mb-3 text-yellow-300" />
          <h3 className="text-xl font-bold mb-2">Keep Up The Great Work! 💪</h3>
          <p className="text-indigo-100">
            Every on-time arrival counts towards your department's success. Let's aim for the top! 🎯
          </p>
        </CardContent>
      </Card>
    </div>
  );
};

export default DepartmentLeaderboard;