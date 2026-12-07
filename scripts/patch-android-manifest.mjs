// Makes sure android/app/src/main/AndroidManifest.xml
//   1. turns on hardware acceleration (smooth WebGL / Three.js in the Android WebView), and
//   2. declares the CAMERA permission (Hand Control mode uses the webcam / selfie camera), and
//   3. declares RECORD_AUDIO (J.A.R.V.I.S. voice commands use the microphone).
// Safe to run repeatedly: it only adds what is missing.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';

const file = 'android/app/src/main/AndroidManifest.xml';

if (!existsSync(file)) {
  console.error(`[patch-android-manifest] ${file} not found. Run "npx cap add android" first.`);
  process.exit(1);
}

let xml = readFileSync(file, 'utf8');
let changed = false;

for (const tag of ['application', 'activity']) {
  const re = new RegExp(`<${tag}(\\s[^>]*?)?>`, 's');
  const m = xml.match(re);
  if (!m) {
    console.error(`[patch-android-manifest] <${tag}> element not found in ${file}`);
    process.exit(1);
  }
  const open = m[0];
  if (/android:hardwareAccelerated\s*=/.test(open)) {
    const fixed = open.replace(/android:hardwareAccelerated\s*=\s*"[^"]*"/, 'android:hardwareAccelerated="true"');
    if (fixed !== open) {
      xml = xml.replace(open, fixed);
      changed = true;
    }
  } else {
    xml = xml.replace(open, open.replace(`<${tag}`, `<${tag} android:hardwareAccelerated="true"`));
    changed = true;
  }
}

// Top-level declarations, inserted right before <application> (never duplicated)
const declarations = [
  {
    test: /<uses-permission\b[^>]*android:name\s*=\s*"android\.permission\.CAMERA"/,
    line: '<uses-permission android:name="android.permission.CAMERA" />',
  },
  {
    test: /<uses-permission\b[^>]*android:name\s*=\s*"android\.permission\.RECORD_AUDIO"/,
    line: '<uses-permission android:name="android.permission.RECORD_AUDIO" />',
  },
  {
    // not required: devices without a camera can still install and use the app
    test: /<uses-feature\b[^>]*android:name\s*=\s*"android\.hardware\.camera"/,
    line: '<uses-feature android:name="android.hardware.camera" android:required="false" />',
  },
];
for (const { test, line } of declarations) {
  if (test.test(xml)) continue;
  const at = xml.indexOf('<application');
  xml = `${xml.slice(0, at)}${line}\n    ${xml.slice(at)}`;
  changed = true;
}

if (changed) {
  writeFileSync(file, xml);
  console.log('[patch-android-manifest] hardware acceleration + CAMERA + RECORD_AUDIO permissions configured.');
} else {
  console.log('[patch-android-manifest] already configured, nothing to do.');
}
