# Lyzana

A Persian, right-to-left React Native prototype for guided skin and scalp photography, mock reports, local history, and comparison. Built with Expo SDK 58 and TypeScript.

## Run on Windows

Run the following command from PowerShell and open [the local preview](http://localhost:8081/).

~~~powershell
powershell -NoProfile -File F:\lyzana\lyzana.ps1 -Task Preview
~~~

For Expo Go, run the following command and scan the QR code on a phone connected to the same network. Use an Expo Go version compatible with SDK 58.

~~~powershell
powershell -NoProfile -File F:\lyzana\lyzana.ps1 -Task Phone -Port 8082
~~~

The launcher directs npm, Expo, Metro, and temporary files to F:\lyzana-tooling. The project and its npm dependencies are in F:\lyzana. The launcher also accepts Install, Check, and Export.

## Try the prototype

1. Tap **آنالیز هوشمند با هوش مصنوعی** and enter a mobile number.
2. Enter the six-digit demo code **۱۲۳۴۵۶**.
3. Choose **پوست** or **مو**, then tap **بعدی**.
4. Take or select one photo per area. Review the photos, replace an individual photo if needed, and start the mock analysis.
5. Open the saved report, review the observations by area, or compare it with another report of the same type.

The code check runs locally and uses a fixed demo code. Reports created in the prototype persist locally on that device. The selected photos are held for the current app session. Results come from bundled mock data.
