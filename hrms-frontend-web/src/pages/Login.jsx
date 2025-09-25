import React, { useState, useContext } from 'react';
import { useNavigate } from 'react-router-dom';
import { AuthContext } from '../context/AuthContext';
import logo from '../assets/logo1.png';
import { RetroGrid } from '../components/magicui/RetroGrid';
import { TypingAnimation } from '../components/magicui/TypingAnimation';
import { ShineBorder } from '../components/magicui/ShineBorder';
import GlareCard from '../components/magicui/GlareCard';
import { cn } from '../components/lib/utils';
import { motion } from 'framer-motion';
import { EyeIcon, EyeSlashIcon } from '@heroicons/react/24/solid';

function AnimatedShinyButton({ children, onClick, className }) {
  return (
    <button
      onClick={onClick}
      className={cn(
        "relative w-full px-6 py-3 text-white font-medium rounded-md bg-gradient-to-r from-indigo-500 via-purple-500 to-pink-500",
        "transition-all duration-300 ease-in-out",
        "hover:shadow-lg hover:shadow-indigo-500/50",
        "before:absolute before:inset-0 before:bg-gradient-to-r before:from-transparent before:via-white/20 before:to-transparent",
        "before:animate-shine before:bg-[length:200%_100%]",
        className
      )}
    >
      {children}
    </button>
  );
}

function Login() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showChangePassword, setShowChangePassword] = useState(false);
  const [changeEmail, setChangeEmail] = useState('');
  const [oldPassword, setOldPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [captchaCode, setCaptchaCode] = useState('');
  const [userCaptcha, setUserCaptcha] = useState('');
  const [error, setError] = useState('');
  const [showOldPassword, setShowOldPassword] = useState(false);
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const { login } = useContext(AuthContext);
  const navigate = useNavigate();

  const generateCaptcha = () => {
    const code = Math.random().toString(36).substring(2, 8).toUpperCase();
    setCaptchaCode(code);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    try {
      const loggedInUser = await login(email, password);
      if (!loggedInUser || !loggedInUser.loginType) {
        alert('Login failed: Invalid user type');
        return;
      }
      const userType = loggedInUser.loginType.toLowerCase();
      if (userType === 'employee') {
        navigate(`/${userType}/employee-dashboard`);
      } else {
        navigate(`/${userType}/dashboard`);
      }
    } catch (err) {
      alert('Login failed');
    }
  };

  const handleChangePassword = async (e) => {
    e.preventDefault();
    setError('');

    if (newPassword !== confirmPassword) {
      setError('Passwords do not match');
      return;
    }

    if (userCaptcha !== captchaCode) {
      setError('Invalid captcha code');
      return;
    }

    try {
      const response = await fetch('http://localhost:5000/api/employees/change-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: changeEmail, oldPassword, newPassword }),
      });

      if (!response.ok) {
        const data = await response.json();
        throw new Error(data.message || 'Failed to change password');
      }

      alert('Password changed successfully');
      setShowChangePassword(false);
      setChangeEmail('');
      setOldPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setUserCaptcha('');
      setCaptchaCode('');
    } catch (err) {
      setError(err.message);
    }
  };

  return (
    <div className="relative h-screen w-full flex flex-col items-center justify-center overflow-hidden bg-white">
      <RetroGrid opacity={0.5} cellSize={80} color="#d1d5db" />
      <motion.div
        initial={{ y: -100, opacity: 0 }}
        animate={{ y: 0, opacity: 1 }}
        transition={{ duration: 0.8 }}
        className="mb-6"
      >
        <img src={logo} alt="Company Logo" className="w-48 h-auto" />
      </motion.div>
      <motion.div
        initial={{ y: -100, opacity: 0 }}
        animate={{ y: 0, opacity: 1 }}
        transition={{ duration: 0.8, delay: 0.2 }}
        className="mb-8"
      >
        <TypingAnimation
          children="WELCOME TO HR MANAGEMENT SYSTEM"
          className="text-center text-4xl font-bold uppercase"
          style={{
            background: 'linear-gradient(90deg, #000000, #6b21a8, #ec4899)',
            WebkitBackgroundClip: 'text',
            WebkitTextFillColor: 'transparent',
          }}
          duration={50}
        />
      </motion.div>
      <motion.div
        initial={{ y: 100, opacity: 0 }}
        animate={{ y: 0, opacity: 1 }}
        transition={{ duration: 0.8, delay: 0.4 }}
      >
        <GlareCard className="relative z-10 w-full max-w-lg p-6">
          <ShineBorder
            borderWidth={2}
            duration={8}
            shineColor={["#000000", "#6b21a8", "#ec4899"]}
          >
            <div className="p-1">
              <div className="relative w-full bg-white rounded-none p-6 shadow-2xl">
                <form onSubmit={handleSubmit} className="space-y-4">
                  <div className="relative">
                    <label
                      htmlFor="email"
                      className="block text-sm font-medium text-gray-700 mb-1"
                    >
                      Email
                    </label>
                    <input
                      id="email"
                      type="email"
                      placeholder="you@example.com"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      required
                      className="w-full px-4 py-2 bg-gray-100 text-gray-900 rounded-lg border border-gray-300 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/50 focus:outline-none transition-all duration-200 placeholder-gray-400"
                    />
                  </div>
                  <div className="relative">
                    <label
                      htmlFor="password"
                      className="block text-sm font-medium text-gray-700 mb-1"
                    >
                      Password
                    </label>
                    <input
                      id="password"
                      type="password"
                      placeholder="••••••••"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      required
                      minLength={6}
                      className="w-full px-4 py-2 bg-gray-100 text-gray-900 rounded-lg border border-gray-300 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/50 focus:outline-none transition-all duration-200 placeholder-gray-400"
                    />
                    {password && password.length < 6 && (
                      <p className="text-sm text-red-600 mt-1">
                        Minimum 6 characters required
                      </p>
                    )}
                  </div>
                  <AnimatedShinyButton type="submit">
                    Login
                  </AnimatedShinyButton>
                </form>
                <div className="mt-4 text-center">
                  <button
                    type="button"
                    onClick={() => {
                      setShowChangePassword(true);
                      generateCaptcha();
                    }}
                    className="text-indigo-500 hover:underline"
                  >
                    Change Password
                  </button>
                </div>
              </div>
            </div>
          </ShineBorder>
        </GlareCard>
      </motion.div>
      {showChangePassword && (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50">
          <motion.div
            initial={{ scale: 0.8, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            transition={{ duration: 0.3 }}
            className="bg-white p-8 rounded-lg shadow-xl w-full max-w-md"
          >
            <h2 className="text-2xl font-bold mb-6 text-gray-800">Change Password</h2>
            {error && <p className="text-red-600 mb-4">{error}</p>}
            <form onSubmit={handleChangePassword} className="space-y-4" autoComplete="off">
              <div>
                <label htmlFor="changeEmail" className="block text-sm font-medium text-gray-700 mb-1">
                  Email
                </label>
                <input
                  id="changeEmail"
                  type="email"
                  placeholder="you@example.com"
                  value={changeEmail}
                  onChange={(e) => setChangeEmail(e.target.value)}
                  required
                  className="w-full px-4 py-2 bg-gray-100 text-gray-900 rounded-lg border border-gray-300 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/50 transition-all duration-200"
                />
              </div>
           <div className="relative">
  <label htmlFor="oldPassword" className="block text-sm font-medium text-gray-700 mb-1">
    Old Password
  </label>
  <input
    id="oldPassword"
    type={showOldPassword ? "text" : "password"}
    placeholder="Old Password"
    value={oldPassword}
    onChange={(e) => setOldPassword(e.target.value)}
    required
    minLength={6}
    autoComplete="current-password"
    className="w-full px-4 py-2 bg-gray-100 text-gray-900 rounded-lg border border-gray-300 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/50 transition-all duration-200 pr-10"
  />
  <button
    type="button"
    onClick={() => setShowOldPassword(!showOldPassword)}
    className="absolute right-2 top-11 h-9 text-gray-600 transform -translate-y-1/2"
  >
    {showOldPassword ? <EyeSlashIcon className="h-5 w-5" /> : <EyeIcon className="h-5 w-5" />}
  </button>
  {oldPassword && oldPassword.length < 6 && (
    <p className="text-sm text-red-600 mt-1">
      Minimum 6 characters required
    </p>
  )}
</div>
<div className="relative">
  <label htmlFor="newPassword" className="block text-sm font-medium text-gray-700 mb-1">
    New Password
  </label>
  <input
    id="newPassword"
    type={showNewPassword ? "text" : "password"}
    placeholder="New Password"
    value={newPassword}
    onChange={(e) => setNewPassword(e.target.value)}
    required
    minLength={6}
    autoComplete="new-password"
    className="w-full px-4 py-2 bg-gray-100 text-gray-900 rounded-lg border border-gray-300 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/50 transition-all duration-200 pr-10"
  />
  <button
    type="button"
    onClick={() => setShowNewPassword(!showNewPassword)}
    className="absolute right-2 top-11 h-9 text-gray-600 transform -translate-y-1/2"
  >
    {showNewPassword ? <EyeSlashIcon className="h-5 w-5" /> : <EyeIcon className="h-5 w-5" />}
  </button>
  {newPassword && newPassword.length < 6 && (
    <p className="text-sm text-red-600 mt-1">
      Minimum 6 characters required
    </p>
  )}
</div>
<div>
  <label htmlFor="confirmPassword" className="block text-sm font-medium text-gray-700 mb-1">
    Confirm Password
  </label>
  <input
    id="confirmPassword"
    type="password"
    placeholder="Confirm Password"
    value={confirmPassword}
    onChange={(e) => setConfirmPassword(e.target.value)}
    required
    autoComplete="new-password"
    className="w-full px-4 py-2 bg-gray-100 text-gray-900 rounded-lg border border-gray-300 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/50 transition-all duration-200"
  />
</div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  Captcha: <span className="font-bold bg-gray-200 px-2 py-1 rounded">{captchaCode}</span>
                </label>
                <input
                  type="text"
                  placeholder="Enter the code above"
                  value={userCaptcha}
                  onChange={(e) => setUserCaptcha(e.target.value.toUpperCase())}
                  required
                  className="w-full px-4 py-2 bg-gray-100 text-gray-900 rounded-lg border border-gray-300 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/50 transition-all duration-200"
                />
              </div>
              <div className="flex justify-end space-x-4">
                <button
                  type="button"
                  onClick={() => {
                    setShowChangePassword(false);
                    setError('');
                    setChangeEmail('');
                    setOldPassword('');
                    setNewPassword('');
                    setConfirmPassword('');
                    setUserCaptcha('');
                    setCaptchaCode('');
                  }}
                  className="px-4 py-2 bg-gray-300 text-gray-800 rounded-md hover:bg-gray-400 transition-all duration-200"
                >
                  Cancel
                </button>
                <AnimatedShinyButton type="submit">
                  Submit
                </AnimatedShinyButton>
              </div>
            </form>
          </motion.div>
        </div>
      )}
    </div>
  );
}

export default Login;