import type { CapacitorConfig } from '@capacitor/cli';

/**
 * Capacitor configuration for wrapping the Groundwork React/Vite SPA (`build/client`)
 * into a single unified iOS & Android app (Homeowner, Contractor, and Supplier roles).
 * See `docs/mobile-capacitor-setup.md` for iOS & Android build commands.
 */
const config: CapacitorConfig = {
  appId: 'com.tryjalla.groundwork',
  appName: 'Groundwork',
  webDir: 'build/client',
  server: {
    // Serves Android WebView over https://localhost so cookies, crypto.subtle,
    // and Supabase PKCE auth behave like production HTTPS.
    androidScheme: 'https',
    iosScheme: 'capacitor',
    // Restrict top-level WebView navigation to Groundwork's own hosts only;
    // Supabase & Stripe requests use fetch() or external browser flows.
    allowNavigation: ['tryjalla.com', '*.tryjalla.com'],
  },
  ios: {
    // Let Groundwork's own CSS `env(safe-area-inset-*)` classes manage notch & home indicator padding.
    contentInset: 'never',
    backgroundColor: '#122d2b',
  },
  android: {
    backgroundColor: '#122d2b',
    allowMixedContent: false,
  },
  plugins: {
    SplashScreen: {
      // Hide immediately via NativeAppBridge once React mounts instead of holding for 1.2s.
      launchShowDuration: 0,
      launchAutoHide: false,
      fadeOutDuration: 120,
      backgroundColor: '#122d2b',
      showSpinner: false,
    },
    SystemBars: {
      // Capacitor 8 edge-to-edge CSS insets for Android API 35/36 & iOS.
      insetsHandling: 'css',
      style: 'DEFAULT',
      hidden: false,
    },
    StatusBar: {
      overlaysWebView: true,
      style: 'LIGHT',
    },
    Keyboard: {
      // Omit `resizeOnFullScreen` so Capacitor 8 `SystemBars` manages IME insets cleanly.
    },
    PushNotifications: {
      presentationOptions: ['badge', 'sound', 'alert'],
    },
  },
};

export default config;
