// Run after "npx cap add android": puts Chroma's own code, icon, permissions and signing key into the Android project.
import fs from 'node:fs';
import path from 'node:path';

const main = 'android/app/src/main';
const res = `${main}/res`;
const java = `${main}/java/com/faizullah/chroma`;

function edit(file, from, to) {
  const text = fs.readFileSync(file, 'utf8');
  if (!text.includes(from)) throw new Error(`Could not find "${from}" in ${file}`);
  fs.writeFileSync(file, text.split(from).join(to));
}
const copy = (name, to) => { fs.mkdirSync(path.dirname(to), { recursive: true }); fs.copyFileSync(`android-setup/${name}`, to); };

copy('MainActivity.java', `${java}/MainActivity.java`);
copy('ChromaMediaPlugin.java', `${java}/ChromaMediaPlugin.java`);
copy('chroma.keystore', 'android/chroma.keystore');
copy('chroma_icon.png', `${res}/drawable-nodpi/chroma_icon.png`);

// replace the default splash pictures
for (const dir of fs.readdirSync(res)) {
  const splash = `${res}/${dir}/splash.png`;
  if (dir.startsWith('drawable') && fs.existsSync(splash)) fs.rmSync(splash);
}
copy('splash.xml', `${res}/drawable/splash.xml`);

const manifest = `${main}/AndroidManifest.xml`;
edit(manifest, '@mipmap/ic_launcher_round', '@drawable/chroma_icon');
edit(manifest, '@mipmap/ic_launcher', '@drawable/chroma_icon');
edit(manifest, '<uses-permission android:name="android.permission.INTERNET" />',
  `<uses-permission android:name="android.permission.INTERNET" />
    <uses-permission android:name="android.permission.READ_MEDIA_AUDIO" />
    <uses-permission android:name="android.permission.READ_EXTERNAL_STORAGE" android:maxSdkVersion="32" />`);
edit(manifest, 'android:allowBackup="true"', 'android:allowBackup="true"\n        android:requestLegacyExternalStorage="true"');

const gradle = 'android/app/build.gradle';
edit(gradle, 'versionCode 1\n', 'versionCode(200 + (System.getenv("GITHUB_RUN_NUMBER") ?: "1").toInteger())\n');
edit(gradle, 'versionName "1.0"', 'versionName("2.1." + (System.getenv("GITHUB_RUN_NUMBER") ?: "1"))');
// a fixed key so a newer apk installs over the old one (personal use only, not for the Play Store)
edit(gradle, '    buildTypes {\n', `    signingConfigs {
        debug {
            storeFile file("../chroma.keystore")
            storeType "pkcs12"
            storePassword "android"
            keyAlias "androiddebugkey"
            keyPassword "android"
        }
    }
    buildTypes {
`);
// dark status bar and navigation bar to match the app
fs.writeFileSync(`${res}/values/colors.xml`, `<?xml version="1.0" encoding="utf-8"?>
<resources>
    <color name="colorPrimary">#0F0B08</color>
    <color name="colorPrimaryDark">#0F0B08</color>
    <color name="colorAccent">#E9D1B9</color>
</resources>
`);
console.log('Android project is ready.');
