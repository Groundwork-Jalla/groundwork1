import type { CapacitorConfig } from '@capacitor/cli';

/**
 * Standalone Capacitor iOS & Android configuration for Groundwork Supplies.
 * Connects to the same Supabase Auth & Postgres database as tryjalla.com while
 * deploying cleanly to its own domain and dedicated mobile app ID.
 */
const config: CapacitorConfig = {
  appId: 'com.tryjalla.supplies',
  appName: 'Groundwork Supplies',
  webDir: 'dist',
  server: {
    androidScheme: 'https',
    iosScheme: 'capacitor',
    allowNavigation: ['supplies.tryjalla.com', '*.tryjalla.com', '*.supabase.co'],
  },
  ios: {
    contentInset: 'never',
    backgroundColor: '#122D2B',
  },
  android: {
    backgroundColor: '#122D2B',
    allowMixedContent: false,
  },
  plugins: {
    SplashScreen: {
      launchShowDuration: 0,
      launchAutoHide: false,
      fadeOutDuration: 120,
      backgroundColor: '#122D2B',
      showSpinner: false,
    },
    StatusBar: {
      overlaysWebView: false,
      style: 'DARK',
      backgroundColor: '#122D2B',
    },
    Keyboard: {
      resizeOnFullScreen: true,
    },
    PushNotifications: {
      presentationOptions: ['badge', 'sound', 'alert'],
    },
  },
};

export default config;
