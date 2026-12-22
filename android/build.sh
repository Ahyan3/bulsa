#!/usr/bin/env bash
# Builds and signs the Bulsa APK with the plain Android SDK tools (no Gradle, no libraries).
# Needs: JDK 17+, ANDROID_HOME with platforms;android-35 and build-tools;35.0.0
# Usage: BULSA_KEYSTORE=/path/bulsa.jks BULSA_KEYSTORE_PASS_FILE=/path/bulsa.pass android/build.sh [out.apk]
# Always sign with the same keystore, or the phone refuses the update.
set -euo pipefail
cd "$(dirname "$0")"
VERSION_CODE=1
VERSION_NAME=1.0
: "${ANDROID_HOME:?set ANDROID_HOME to the Android SDK}"
: "${BULSA_KEYSTORE:?}" "${BULSA_KEYSTORE_PASS_FILE:?}"
TOOLS="$ANDROID_HOME/build-tools/35.0.0"
JAR="$ANDROID_HOME/platforms/android-35/android.jar"
OUT="$(realpath -m "${1:-build/bulsa-$VERSION_NAME.apk}")"

rm -rf build && mkdir -p build/{gen,classes,test,dex} "$(dirname "$OUT")"

javac -encoding UTF-8 -d build/test src/com/ahyan3/bulsa/{Links,Dues}.java test/LogicTest.java
java -Dfile.encoding=UTF-8 -cp build/test com.ahyan3.bulsa.LogicTest

"$TOOLS/aapt2" compile --dir res -o build/res.zip
"$TOOLS/aapt2" link -I "$JAR" --manifest AndroidManifest.xml --java build/gen -o build/base.apk \
  --min-sdk-version 26 --target-sdk-version 35 \
  --version-code "$VERSION_CODE" --version-name "$VERSION_NAME" build/res.zip
javac -encoding UTF-8 -source 11 -target 11 -Xlint:-options -Xlint:-deprecation -classpath "$JAR" -d build/classes \
  $(find src build/gen -name '*.java')
"$TOOLS/d8" --release --min-api 26 --lib "$JAR" --output build/dex $(find build/classes -name '*.class')
(cd build/dex && zip -q ../base.apk classes.dex)
"$TOOLS/zipalign" -f 4 build/base.apk build/aligned.apk
"$TOOLS/apksigner" sign --ks "$BULSA_KEYSTORE" --ks-pass "file:$BULSA_KEYSTORE_PASS_FILE" --out "$OUT" build/aligned.apk
"$TOOLS/apksigner" verify "$OUT"
echo "Built $OUT"
