import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import {
  apiOrigin,
  apiUrl,
  authCallbackOrigin,
  installNativeApiBridge,
  isNativeApp,
  nativePlatform,
  parseNativeDeepLink,
} from '@/lib/mobile/runtime';
import { compressImageForUpload } from '@/lib/mobile/compress-image';
import { isSafeInternalPath } from '@/lib/auth/post-auth-path';
import { isAllowedCorsOrigin } from '../../../api/_lib/cors';

describe('Capacitor mobile runtime helpers', () => {
  it('stays a zero-overhead pass-through on standard web browsers', () => {
    const fakeWeb = { location: { protocol: 'https:', origin: 'https://tryjalla.com' } } as unknown as Window;
    expect(isNativeApp(fakeWeb)).toBe(false);
    expect(nativePlatform(fakeWeb)).toBe('web');
    expect(apiOrigin(false, 'https://tryjalla.com')).toBe('');
    expect(apiUrl('/api/events?action=live-chat', false, 'https://tryjalla.com')).toBe('/api/events?action=live-chat');
    expect(authCallbackOrigin('https://tryjalla.com', false)).toBe('https://tryjalla.com');
  });

  it('detects Capacitor iOS & Android shells and rewrites /api/* URLs cleanly', () => {
    const fakeIos = {
      Capacitor: { isNativePlatform: () => true, getPlatform: () => 'ios' },
      location: { protocol: 'capacitor:', origin: 'capacitor://localhost' },
    } as unknown as Window;
    expect(isNativeApp(fakeIos)).toBe(true);
    expect(nativePlatform(fakeIos)).toBe('ios');
    expect(apiOrigin(true, '')).toBe('https://www.tryjalla.com');
    expect(apiUrl('/api/events?action=live-chat', true, 'https://tryjalla.com')).toBe(
      'https://tryjalla.com/api/events?action=live-chat',
    );
    expect(apiUrl('https://other.example/x', true, 'https://tryjalla.com')).toBe('https://other.example/x');
  });

  it('never leaks capacitor:// or ionic:// origins into auth callback URLs', () => {
    expect(authCallbackOrigin('capacitor://localhost', true, '')).toBe('https://www.tryjalla.com');
    expect(authCallbackOrigin('ionic://localhost', false, 'https://staging.tryjalla.com')).toBe(
      'https://staging.tryjalla.com',
    );
  });

  it('parses Universal Links and custom-scheme deep links while rejecting untrusted hosts', () => {
    expect(parseNativeDeepLink('https://tryjalla.com/invite/tok123?role=client')).toBe('/invite/tok123?role=client');
    expect(parseNativeDeepLink('https://www.tryjalla.com/auth/callback?code=abc')).toBe('/auth/callback?code=abc');
    expect(parseNativeDeepLink('com.tryjalla.groundwork://projects/p1?tab=stages')).toBe('/projects/p1?tab=stages');
    expect(parseNativeDeepLink('https://evil.example/invite/tok123')).toBeNull();
    expect(parseNativeDeepLink('http://tryjalla.com/invite/tok123')).toBeNull();
    expect(parseNativeDeepLink('javascript:alert(1)')).toBeNull();
  });

  it('hardens internal redirect paths and production CORS allowlist', () => {
    expect(isSafeInternalPath('/dashboard')).toBe(true);
    expect(isSafeInternalPath('//evil.example')).toBe(false);
    expect(isSafeInternalPath('/\\evil.example')).toBe(false);
    expect(isSafeInternalPath('/ok\nSet-Cookie: a=b')).toBe(false);

    expect(isAllowedCorsOrigin('capacitor://localhost')).toBe(true);
    expect(isAllowedCorsOrigin('https://localhost')).toBe(true);
    expect(isAllowedCorsOrigin('https://evil.example')).toBe(false);
    const prevVercel = process.env.VERCEL_ENV;
    process.env.VERCEL_ENV = 'production';
    expect(isAllowedCorsOrigin('http://localhost')).toBe(false);
    if (prevVercel === undefined) delete process.env.VERCEL_ENV;
    else process.env.VERCEL_ENV = prevVercel;
  });

  it('rewrites relative /api/* fetches only when native bridge is active', async () => {
    const spy = vi.fn().mockResolvedValue(new Response('{}', { status: 200 }));
    const fakeAndroid = {
      Capacitor: { isNativePlatform: () => true, getPlatform: () => 'android' },
      location: { protocol: 'https:', origin: 'https://localhost' },
      fetch: spy,
    } as unknown as Window;

    const teardown = installNativeApiBridge(fakeAndroid);
    await fakeAndroid.fetch('/api/events?action=live-chat', { method: 'POST' });
    await fakeAndroid.fetch('https://abc.supabase.co/rest/v1/projects');
    teardown();

    expect(spy).toHaveBeenNthCalledWith(1, 'https://www.tryjalla.com/api/events?action=live-chat', { method: 'POST' });
    expect(spy).toHaveBeenNthCalledWith(2, 'https://abc.supabase.co/rest/v1/projects', undefined);
  });

  it('leaves PDFs and small images untouched in compressImageForUpload', async () => {
    const pdf = new File([new Uint8Array(500_000)], 'receipt.pdf', { type: 'application/pdf' });
    const smallImg = new File([new Uint8Array(100_000)], 'photo.jpg', { type: 'image/jpeg' });
    expect(await compressImageForUpload(pdf)).toBe(pdf);
    expect(await compressImageForUpload(smallImg)).toBe(smallImg);
  });

  it('keeps Android and iOS native security, deep-link, and EN/FR localization parity', () => {
    const root = resolve(__dirname, '../../..');

    // Android manifest + security + EN/FR localeConfig
    const manifest = readFileSync(resolve(root, 'android/app/src/main/AndroidManifest.xml'), 'utf8');
    expect(manifest).toContain('android:allowBackup="false"');
    expect(manifest).toContain('android:usesCleartextTraffic="false"');
    expect(manifest).toContain('android:networkSecurityConfig="@xml/network_security_config"');
    expect(manifest).toContain('android:localeConfig="@xml/locales_config"');
    expect(manifest).toContain('android:host="www.tryjalla.com"');
    expect(manifest).toContain('android:scheme="com.tryjalla.groundwork"');

    const netSec = readFileSync(resolve(root, 'android/app/src/main/res/xml/network_security_config.xml'), 'utf8');
    expect(netSec).toContain('cleartextTrafficPermitted="false"');

    const localesCfg = readFileSync(resolve(root, 'android/app/src/main/res/xml/locales_config.xml'), 'utf8');
    expect(localesCfg).toContain('android:name="en"');
    expect(localesCfg).toContain('android:name="fr"');

    // iOS Info.plist + PrivacyInfo + Entitlements + EN/FR InfoPlist.strings wired into Xcode pbxproj
    const plist = readFileSync(resolve(root, 'ios/App/App/Info.plist'), 'utf8');
    expect(plist).toContain('<key>ITSAppUsesNonExemptEncryption</key>');
    expect(plist).toContain('<key>CFBundleLocalizations</key>');
    expect(plist).toContain('<string>fr</string>');
    expect(plist).toContain('<string>com.tryjalla.groundwork</string>');

    const entitlements = readFileSync(resolve(root, 'ios/App/App/App.entitlements'), 'utf8');
    expect(entitlements).toContain('applinks:www.tryjalla.com');
    expect(entitlements).toContain('applinks:tryjalla.com');

    const privacy = readFileSync(resolve(root, 'ios/App/App/PrivacyInfo.xcprivacy'), 'utf8');
    expect(privacy).toContain('NSPrivacyAccessedAPICategoryUserDefaults');
    expect(privacy).toContain('CA92.1');

    const frStrings = readFileSync(resolve(root, 'ios/App/App/fr.lproj/InfoPlist.strings'), 'utf8');
    expect(frStrings).toContain('NSCameraUsageDescription');
    expect(frStrings).toContain('appareil photo');

    const pbxproj = readFileSync(resolve(root, 'ios/App/App.xcodeproj/project.pbxproj'), 'utf8');
    expect(pbxproj).toContain('fr.lproj/InfoPlist.strings');
    expect(pbxproj).toContain('en.lproj/InfoPlist.strings');
    expect(pbxproj).toContain('PrivacyInfo.xcprivacy');
    expect(pbxproj).toContain('CODE_SIGN_ENTITLEMENTS = App/App.entitlements');
    expect(pbxproj).toContain('MARKETING_VERSION = 1.0.0');

    // Native apps skip marketing landing page and open animated Groundwork splash into onboarding
    const landingRoute = readFileSync(resolve(root, 'src/app/routes/landing.tsx'), 'utf8');
    expect(landingRoute).toContain('isNativeApp()');
    expect(landingRoute).toContain('navigate("/auth/signup", { replace: true })');

    const publicLayout = readFileSync(resolve(root, 'src/app/routes/_public-layout.tsx'), 'utf8');
    expect(publicLayout).toContain("isNativeApp() && pathname === '/'");

    const splash = readFileSync(resolve(root, 'src/components/mobile/NativeLaunchSplash.tsx'), 'utf8');
    expect(splash).toContain('Groundwork');
    expect(splash).toContain('by Jalla');
    expect(splash).toContain('items-center justify-center');
  });
});
