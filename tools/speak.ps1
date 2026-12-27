# Speaks media/narration.json with the Windows built-in voice "Microsoft Mark" into one WAV per line.
param([string]$Out = "$PWD\media\build\voice")
Add-Type -AssemblyName System.Runtime.WindowsRuntime
[Windows.Media.SpeechSynthesis.SpeechSynthesizer, Windows.Media.SpeechSynthesis, ContentType = WindowsRuntime] | Out-Null
$asTask = ([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object { $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation`1' })[0]
$s = New-Object Windows.Media.SpeechSynthesis.SpeechSynthesizer
$s.Voice = [Windows.Media.SpeechSynthesis.SpeechSynthesizer]::AllVoices | Where-Object DisplayName -like '*Mark*' | Select-Object -First 1
$s.Options.SpeakingRate = 1.04
New-Item -ItemType Directory -Force $Out | Out-Null
$scenes = Get-Content "$PWD\media\narration.json" -Raw -Encoding UTF8 | ConvertFrom-Json
foreach ($c in $scenes) { $i = 0; foreach ($line in $c.lines) {
  $say = $line -replace 'CrossCue', 'Cross Cue' -replace 'OpenStreetMap', 'Open Street Map'
  $t = $asTask.MakeGenericMethod([Windows.Media.SpeechSynthesis.SpeechSynthesisStream]).Invoke($null, @($s.SynthesizeTextToStreamAsync($say))); $t.Wait()
  $st = [System.IO.WindowsRuntimeStreamExtensions]::AsStreamForRead($t.Result); $f = [IO.File]::Create("$Out\$($c.id)$i.wav"); $st.CopyTo($f); $f.Close(); $i++ } }
"$((Get-ChildItem $Out -Filter *.wav).Count) lines spoken"
