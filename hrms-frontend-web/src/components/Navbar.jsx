import React, { useEffect, useRef, useContext, useState } from "react";
import { motion } from "framer-motion";
import { useNavigate, useLocation } from "react-router-dom";
import { Menu, Transition } from "@headlessui/react";
import Notification from "./Notification";
import { AuthContext } from "../context/AuthContext";
import logo from "../assets/logo.png";
import io from "socket.io-client";
import { Menu as MenuIcon, ChevronDown } from "lucide-react";
import api from '../services/api';

function Navbar() {
  const { user, logout, loading } = useContext(AuthContext);
  const navigate = useNavigate();
  const location = useLocation();
  const socketRef = useRef(null);
  const [isHodMode, setIsHodMode] = useState(true); // Toggle state for HOD/User mode
  const [isUserManager, setIsUserManager] = useState(false);

  // Manager-specific module restrictions
  const managerModuleRestrictions = {
    23001: ['odApproval'], // Manminder - hide OD Approval
    23004: ['odApproval', 'employeeList', 'shiftManagement'], // Vicky - hide OD Approval, Employee List, Shift Management
    24001: ['odApproval'], // Shehzad - hide OD Approval
    17001: ['shiftManagement'], // JatinderPal - hide Shift Management
    26022: ['shiftManagement'], // Surender Pal Sharma - hide Shift Management
    24024: ['shiftManagement'], // Jagvir Singh - hide Shift Management
    25018: ['shiftManagement'], // Karan Kumar - hide Shift Management
  };

  // Default restrictions for all managers (unless overridden above)
  const defaultManagerRestrictions = ['shiftManagement'];

  // Function to check if a module should be shown for a manager
  const shouldShowModule = (moduleName) => {
    if (!isUserManager || user?.loginType !== 'Employee') {
      return false; // Not a manager, don't show any manager modules
    }

    const employeeId = Number(user?.employeeId);
    
    // Get restrictions for this specific employee, or use defaults
    const restrictions = managerModuleRestrictions[employeeId] || defaultManagerRestrictions;
    
    // Show module if it's NOT in the restrictions list
    return !restrictions.includes(moduleName);
  };

  // Define menu items with categorized Apply and Approve dropdowns
  const menuItems = {
    Admin: [
      { text: "Admin Panel", path: "/admin/dashboard" },
      { text: "Daily Attendance Update", path: "/admin/daily-attendance" },
      { text: "AWI List", path: "/admin/awi-list" },
      {
        text: "New Joiner SetUp",
        subItems: [
           { text: "Add Employee", path: "/admin/add-employee" },
           { text: "Leave Flow Module", path: "/admin/set-approval-chain" },
      { text: "OD Flow Set Up", path: "/admin/od-flow-setup" },
      { text: "General Approval Module", path: "/admin/general-approval" },
        ],
      },

      {
        text: "Employee Operations",
        subItems:[
 { text: "Employees", path: "/admin/employees" },
      { text: "Attendance", path: "/admin/attendance" },
      { text: "Shift Viewer", path: "/admin/shift-viewer" },
      { text: "Leave Balance Updations", path: "/admin/leave-count" },
      { text: "Leave Management", path: "/admin/hr-leave-entry" },
      { text: "Manager Management", path: "/admin/manager-management" },
         
        ],

      },
      {
        text: "Acknowledge",
        subItems: [
          { text: "Acknowledge Leave", path: "/admin/approval-page" },
          { text: "Acknowledge OD", path: "/admin/od-approval-page" },
          { text: "Acknowledge OT", path: "/admin/approve-ot" },
          { text: "Acknowledge Compensatory", path: "/admin/compensatory-list" },
       //   { text: "Acknowledge Punch Missed", path: "/admin/approve-punch-missed" },
        ],
      },
     // { text: "Payroll Download", path: "/admin/payroll-download" },
     // { text: "Generate Letters", path: "/admin/generate-letters" },
    
     
      
     
    ],
    CEO: [
      { text: "Dashboard", path: "/ceo/dashboard" },
      { text: "Employees", path: "/ceo/employees" },
      { text: "Attendance", path: "/ceo/attendance" },
    
      { text: "Approve OT", path: "/ceo/approve-ot" },
      { text: "Approve Compensatory", path: "/ceo/compensatory-list" },
    //  { text: "Approve Punch Missed", path: "/ceo/approve-punch-missed" },
      { text: "Leave Approval Page", path: "/ceo/approval-page" },
      { text: "OD Approval", path: "/ceo/od-approval-page" },
    ],
    HOD: [
      ...(isHodMode
        ? [
            { text: "HoD Panel", path: "/hod/dashboard" },
            { text: "Employees", path: "/hod/employees" },

        {
  text: "Shift Management",
  subItems: [
    ...(![23006].includes(Number(user?.employeeId)) ? [
      { text: "Shift Manager", path: "/hod/shift-management" },
    ] : []),
    { text: "Shift Viewer", path: "/hod/shift-viewer" },
  ]
},
          
            { text: "Attendance", path: "/hod/attendance" },
           
            {
              text: "Approvals",
              subItems: [
                 { text: "Approve Leave", path: "/hod/approval-page" },
              
                ...(user?.department?.name &&
                ["Production", "Mechanical", "AMETL","Inspection","Testing"].includes(user.department.name)
                  ? [{ text: "Approve OT", path: "/hod/approve-ot" },
                   { text: "Approve Compensatory", path: "/hod/compensatory-list" }

                  ]
                  : []),
              //  { text: "Approve Punch Missed", path: "/hod/approve-punch-missed" },
                { text: "OD Approvals", path: "/hod/od-approval-page" },
                { text: "Approve OT", path: "/hod/approve-ot" },
                { text: "Approve Compensatory", path: "/hod/compensatory-list" },
              ],
            },
          ]
        : [
            { text: "My Workspace", path: "/hod/employee-dashboard" },
             {
              text: "Submit Request",
              subItems: [
                { text: "Apply Leave", path: "/hod/leave" },
                { text: "Apply OD", path: "/hod/od" },
              //  { text: "Apply Punch Missed", path: "/hod/punch-missed" },
              ],
            },
            {
              text: "My Requests",
              subItems: [
              //  { text: "Applied Leave", path: "/hod/hod-my-leave-list" },
                { text: "Applied Leave", path: "/hod/leave-list" },
               { text: "Applied OD", path: "/hod/approve-od" },
             
             
               
                ...(user?.department?.name &&
                ["Production", "Mechanical", "AMETL","Testing","Inspection"].includes(user.department.name) ||
                user?.designation &&
                ["Technician", "Sr. Technician", "Junior Engineer"].includes(user.designation)
                  ? [{ text: "Applied OT", path: "/employee/approve-ot" },
                    
                  ]
                  : []),
               // { text: "Applied Punch Missed", path: "/employee/punch-missed-list" },
              ],
            },
           
          ]),
    ],
Employee: [
  { text: "My Workspace", path: "/employee/employee-dashboard" },
 
  {
    text: "Submit Request",
    subItems: [
      { text: "Apply Leave", path: "/employee/leave" },
      { text: "Apply OD", path: "/employee/od" },
    ],
  },
  {
    text: "My Requests",
    subItems: [
      { text: "Applied Leave", path: "/employee/leave-list" },
      { text: "Applied OD", path: "/employee/od-list" },
      { text: "Applied Compensatory", path: "/employee/compensatory-list" },
      ...(user?.department?.name &&
      ["Production", "Mechanical", "AMETL","Testing","Inspection"].includes(user.department.name) ||
      user?.designation &&
      ["Technician", "Sr. Technician", "Junior Engineer"].includes(user.designation)
        ? [
            { text: "Applied OT", path: "/employee/approve-ot" },
            { text: "Manual OT Addition", path: "/employee/manual-ot-page" },
          ]
        : []),
    ],
  },

  // Manager-specific modules with permissions
  ...(isUserManager ? [
    ...(shouldShowModule('leaveApproval') ? [
      { text: "Approve Leave", path: "/employee/approval-page" }
    ] : []),
    ...(shouldShowModule('odApproval') ? [
      { text: "OD Approval", path: "/employee/od-approval-page" }
    ] : []),
    ...(shouldShowModule('employeeList') ? [
      { text: "Employees", path: "/employee/employees" }
    ] : []),
    ...(shouldShowModule('shiftManagement') ? [
      { text: "Shift Management", path: "/employee/shift-management" }
    ] : []),
  ] : []),

  { text: "Attendance", path: "/employee/attendance" },
],
  };

  const handleLogoClick = () => {
    if (!user) return;
    const defaultPaths = {
      Admin: "/admin/dashboard",
      CEO: "/ceo/dashboard",
      HOD: "/hod/dashboard",
      Employee: "/employee/employee-dashboard",
    };
    navigate(defaultPaths[user?.loginType] || "/");
  };

  const handleNavigation = (item, subItem = null) => {
    const path = subItem ? subItem.path : item.path;
    if (path) {
      navigate(path);
    }
  };

  const handleLogout = () => {
    logout();
    navigate("/login");
  };

  const handleToggleMode = () => {
    setIsHodMode((prev) => !prev);
  };

  useEffect(() => {
    if (!socketRef.current) {
     socketRef.current = io("http://52.66.243.94", { //hey android
       withCredentials: true,
    //  });
    // socketRef.current = io("http://10.42.242.131:5000", {
  // withCredentials: true,
  transports: ['websocket', 'polling'],
});
    }

    const socket = socketRef.current;

    if (user?.employeeId) {
      socket.emit("join", user.employeeId);
    }

    socket.on("notification", (data) => {
      alert("🔔 New Notification: " + data.message);
    });

    return () => {
      socket.disconnect();
      socketRef.current = null;
    };
  }, [user]);

  // Check if user is a manager
useEffect(() => {
  const checkManagerStatus = async () => {
    if (user?.loginType === 'Employee' && user?.id) {
      try {
        const response = await api.get(`/employees/${user.id}`);
        setIsUserManager(response.data.isManager || false);
      } catch (err) {
        console.error('Error fetching manager status:', err);
        setIsUserManager(false);
      }
    } else {
      setIsUserManager(false);
    }
  };

  checkManagerStatus();
}, [user]);

  const userInitial = user?.name?.charAt(0)?.toUpperCase() || "G";

  if (loading) {
    return (
      <motion.header
        initial={{ y: -100 }}
        animate={{ y: 0 }}
        transition={{ type: "spring", stiffness: 120 }}
        className="fixed top-0 left-0 right-0 h-16 bg-gradient-to-r from-background to-muted shadow-lg z-50 rounded-md"
      >
        <div className="flex items-center justify-between h-full px-4 md:px-6">
          <motion.img
            src={logo}
            alt="Company Logo"
            className="h-12 cursor-pointer"
            whileHover={{ scale: 1.05 }}
            onClick={handleLogoClick}
          />
          <div className="flex items-center space-x-4">
            <span className="text-foreground font-medium">Loading...</span>
          </div>
        </div>
      </motion.header>
    );
  }

  return (
    <motion.header
      initial={{ y: -100 }}
      animate={{ y: 0 }}
      transition={{ type: "spring", stiffness: 120 }}
      className="fixed top-0 left-0 right-0 h-16 bg-gradient-to-r from-background to-muted shadow-lg z-50 rounded-md"
    >
      <div className="flex items-center justify-between h-full px-4 md:px-6">
        <div className="flex items-center space-x-4">
          <motion.img
            src={logo}
            alt="Company Logo"
            className="h-12 cursor-pointer"
            whileHover={{ scale: 1.05 }}
            onClick={handleLogoClick}
          />

          {user && (
            <nav className="hidden md:flex items-center space-x-2">
              {menuItems[user.loginType]?.map((item, index) => (
                <div key={index} className="relative">
                  {item.subItems ? (
                    <Menu as="div" className="relative inline-block text-left">
                      <Menu.Button
                        as={motion.div}
                        whileHover={{ scale: 1.05 }}
                        whileTap={{ scale: 0.95 }}
                        className={`px-3 py-2 rounded-md text-sm font-medium cursor-pointer transition-colors duration-200 flex items-center space-x-1 ${
                          item.subItems.some(
                            (subItem) => location.pathname === subItem.path
                          )
                            ? "bg-muted text-foreground"
                            : "text-muted-foreground hover:bg-muted hover:text-foreground"
                        }`}
                        aria-label={`Open ${item.text} dropdown`}
                      >
                        <span>{item.text}</span>
                        <ChevronDown className="h-4 w-4" />
                      </Menu.Button>
                      <Transition
                        as={React.Fragment}
                        enter="transition ease-out duration-100"
                        enterFrom="transform opacity-0 scale-95"
                        enterTo="transform opacity-100 scale-100"
                        leave="transition ease-in duration-75"
                        leaveFrom="transform opacity-100 scale-100"
                        leaveTo="transform opacity-0 scale-95"
                      >
                        <Menu.Items className="absolute left-0 mt-2 w-56 origin-top-left bg-popover rounded-lg shadow-xl p-2 z-50 border">
                          {item.subItems.map((subItem, subIndex) => (
                            <Menu.Item key={subIndex}>
                              {({ active }) => (
                                <div
                                  className={`px-4 py-2 text-sm cursor-pointer transition-colors duration-200 ${
                                    location.pathname === subItem.path
                                      ? "bg-muted font-semibold text-foreground"
                                      : active
                                      ? "bg-muted text-foreground"
                                      : "text-foreground"
                                  }`}
                                  onClick={() =>
                                    handleNavigation(item, subItem)
                                  }
                                  aria-label={subItem.text}
                                >
                                  {subItem.text}
                                </div>
                              )}
                            </Menu.Item>
                          ))}
                        </Menu.Items>
                      </Transition>
                    </Menu>
                  ) : (
                    <motion.div
                      whileHover={{ scale: 1.05 }}
                      whileTap={{ scale: 0.95 }}
                      className={`px-3 py-2 rounded-md text-sm font-medium cursor-pointer transition-colors duration-200 ${
                        location.pathname === item.path
                          ? "bg-muted text-foreground"
                          : "text-muted-foreground hover:bg-muted hover:text-foreground"
                      }`}
                      onClick={() => handleNavigation(item)}
                      aria-label={item.text}
                    >
                      {item.text}
                    </motion.div>
                  )}
                </div>
              ))}
            </nav>
          )}

          {user && (
            <div className="md:hidden">
              <Menu as="div" className="relative inline-block text-left">
                <Menu.Button
                  as={motion.div}
                  whileHover={{ scale: 1.1 }}
                  className="text-muted-foreground hover:text-foreground cursor-pointer"
                  aria-label="Open mobile menu"
                >
                  <MenuIcon className="h-6 w-6" />
                </Menu.Button>
                <Transition
                  as={React.Fragment}
                  enter="transition ease-out duration-100"
                  enterFrom="transform opacity-0 scale-95"
                  enterTo="transform opacity-100 scale-100"
                  leave="transition ease-in duration-75"
                  leaveFrom="transform opacity-100 scale-100"
                  leaveTo="transform opacity-0 scale-95"
                >
                  <Menu.Items className="absolute left-0 mt-2 w-56 origin-top-left bg-popover rounded-lg shadow-xl p-2 z-50">
                    {menuItems[user.loginType]?.map((item, index) => (
                      <div key={index}>
                        {item.subItems ? (
                          <div className="py-1">
                            <div className="px-4 py-2 text-sm font-semibold text-foreground">
                              {item.text}
                            </div>
                            {item.subItems.map((subItem, subIndex) => (
                              <Menu.Item key={subIndex}>
                                {({ active }) => (
                                  <div
                                    className={`pl-6 py-2 text-sm cursor-pointer transition-colors duration-200 ${
                                      location.pathname === subItem.path
                                        ? "bg-muted font-semibold text-foreground"
                                        : active
                                        ? "bg-muted text-foreground"
                                        : "text-foreground"
                                    }`}
                                    onClick={() =>
                                      handleNavigation(item, subItem)
                                    }
                                    aria-label={subItem.text}
                                  >
                                    {subItem.text}
                                  </div>
                                )}
                              </Menu.Item>
                            ))}
                          </div>
                        ) : (
                          <Menu.Item>
                            {({ active }) => (
                              <div
                                className={`px-4 py-2 text-sm cursor-pointer transition-colors duration-200 ${
                                  location.pathname === item.path
                                    ? "bg-muted font-semibold text-foreground"
                                    : active
                                    ? "bg-muted text-foreground"
                                    : "text-foreground"
                                }`}
                                onClick={() => handleNavigation(item)}
                                aria-label={item.text}
                              >
                                {item.text}
                              </div>
                            )}
                          </Menu.Item>
                        )}
                      </div>
                    ))}
                  </Menu.Items>
                </Transition>
              </Menu>
            </div>
          )}
        </div>

      <div className="flex items-center space-x-4">
  <Notification />
  {user?.loginType === "HOD" && (
<div
  className="flex items-center justify-between w-fit px-4 py-2 rounded-xl border border-gray-300 shadow-md relative overflow-hidden"
  style={{
    backgroundColor: '#fff',
  }}
>
  {/* Soft background image on right */}
  <div
    className="absolute right-0 top-0 h-full w-24 opacity-50 pointer-events-none"
    style={{
     // backgroundImage: `url('https://www.shutterstock.com/image-vector/home-office-workspace-concept-blank-260nw-2310237331.jpg')`,
      backgroundSize: 'cover',
      backgroundPosition: 'center right',
      backgroundRepeat: 'no-repeat',
    }}
  />

  <span
    className={`text-base font-bold tracking-wide mr-4 z-10 ${
      isHodMode ? 'text-gray-800' : 'text-gray-800'
    }`}
  >
    {isHodMode ? 'HoD Mode' : 'User Mode'}
  </span>

  <button
    onClick={handleToggleMode}
    className={`relative w-14 h-7 rounded-full transition-colors duration-300 focus:outline-none border z-10 ${
      isHodMode ? 'bg-gray-600' : 'bg-gray-600'
    } border-gray-400`}
  >
    <motion.span
      layout
      transition={{ type: 'spring', stiffness: 500, damping: 30 }}
      className="absolute top-1 left-1 h-5 w-5 rounded-full bg-white shadow-sm"
      animate={{ x: isHodMode ? 28 : 0 }}
    />
  </button>
</div>


  )}
  {user ? (
    <Menu as="div" className="relative inline-block text-left">
      <Menu.Button
        as={motion.div}
        whileHover={{ scale: 1.1 }}
        className="w-10 h-10 rounded-full bg-primary flex items-center justify-center text-primary-foreground font-bold text-lg cursor-pointer shadow-md"
        aria-label="Open user menu"
      >
        {userInitial}
      </Menu.Button>
      <Transition
        as={React.Fragment}
        enter="transition ease-out duration-100"
        enterFrom="transform opacity-0 scale-95"
        enterTo="transform opacity-100 scale-100"
        leave="transition ease-in duration-75"
        leaveFrom="transform opacity-100 scale-100"
        leaveTo="transform opacity-0 scale-95"
      >
        <Menu.Items className="absolute right-0 mt-2 w-56 origin-top-right bg-popover rounded-lg shadow-xl p-2 z-50 border">
          <div className="px-4 py-2 border-b border-border">
            <p className="text-sm font-medium text-foreground">
              {user.name || "Guest"}
            </p>
            <p className="text-xs text-muted-foreground">
              {user.email || "No email"}
            </p>
          </div>
          {user.role !== "Admin" && (
            <Menu.Item>
              {({ active }) => (
                <div
                  className={`px-4 py-2 text-sm text-foreground cursor-pointer transition-colors duration-200 ${
                    active ? "bg-gray-200" : ""
                  }`}
                  onClick={() =>
                    navigate(`/${user?.loginType.toLowerCase()}/profile`)
                  }
                  aria-label="View profile"
                >
                  Profile
                </div>
              )}
            </Menu.Item>
          )}
          <Menu.Item>
            {({ active }) => (
              <div
                className={`px-4 py-2 text-sm text-foreground cursor-pointer transition-colors duration-200 ${
                  active ? "bg-gray-200" : ""
                }`}
                onClick={handleLogout}
                aria-label="Logout"
              >
                Logout
              </div>
            )}
          </Menu.Item>
        </Menu.Items>
      </Transition>
    </Menu>
  ) : (
    <span className="text-foreground font-medium">Guest</span>
  )}
</div>
      </div>
    </motion.header>
  );
}

export default Navbar;