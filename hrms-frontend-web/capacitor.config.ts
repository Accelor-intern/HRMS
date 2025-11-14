import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.accelormicrosystems.hrms',
  appName: 'HRMS',
  webDir: 'dist',
  server: {
    androidScheme: 'http',  // ← Changed from 'https' to 'http'
    cleartext: true,
    allowNavigation: ['52.66.243.94']  // ← Added this
  },
  plugins: {
    SplashScreen: {
      launchShowDuration: 2000,
      backgroundColor: "#ffffff"
    }
  }
};

export default config;