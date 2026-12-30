#!/usr/bin/env bash
# The app's link, reminder and lock checks. Needs only a JDK, not the Android SDK.
set -euo pipefail
cd "$(dirname "$0")"
rm -rf build/test && mkdir -p build/test
javac -encoding UTF-8 -d build/test src/com/ahyan3/bulsa/{Links,Dues,Lock}.java test/LogicTest.java
java -Dfile.encoding=UTF-8 -cp build/test com.ahyan3.bulsa.LogicTest
