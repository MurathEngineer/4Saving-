/**
 * 4Sving Multi-Store Native Wrapper Configuration (Capacitor)
 * Enables packaging the compiled Vite bundle (`dist/`) for:
 * - Google Play Store (Android .aab)
 * - Apple App Store (iOS .ipa via Xcode)
 * - Huawei AppGallery (Android .apk / .aab)
 */
const config = {
  appId: 'com.foursving.app',
  appName: '4Sving',
  webDir: 'dist',
  server: {
    androidScheme: 'https',
    iosScheme: 'https',
  },
  plugins: {
    SplashScreen: {
      launchAutoHide: true,
      backgroundColor: '#141619',
    },
  },
};

export default config;
