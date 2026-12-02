// Makes sure android/app/src/main/AndroidManifest.xml turns on hardware acceleration
// (needed for smooth WebGL / Three.js in the Android WebView).
// Safe to run repeatedly: it only adds the attribute where it is missing.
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

if (changed) {
  writeFileSync(file, xml);
  console.log('[patch-android-manifest] hardware acceleration enabled.');
} else {
  console.log('[patch-android-manifest] already configured, nothing to do.');
}
