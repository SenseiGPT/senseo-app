param([string]$Source = (Join-Path $PSScriptRoot '../build/icon-source.png'))
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Drawing
$iconRoot = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '../build'))
$iconOutput = Join-Path $iconRoot 'icon.ico'
$sourceImage = [Drawing.Image]::FromFile([IO.Path]::GetFullPath($Source))
$iconSizes = @(16, 20, 24, 32, 40, 48, 64, 128, 256)
$iconFrames = New-Object 'System.Collections.Generic.List[byte[]]'
try {
    foreach ($iconSize in $iconSizes) {
        $bitmap = New-Object Drawing.Bitmap($iconSize, $iconSize, [Drawing.Imaging.PixelFormat]::Format32bppArgb)
        $graphics = [Drawing.Graphics]::FromImage($bitmap)
        $stream = New-Object IO.MemoryStream
        try {
            # Preserve the supplied logo and background; fit it without stretching.
            $graphics.Clear([Drawing.Color]::White)
            $graphics.InterpolationMode = [Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
            $graphics.PixelOffsetMode = [Drawing.Drawing2D.PixelOffsetMode]::HighQuality
            $iconScale = [Math]::Min($iconSize / [double]$sourceImage.Width, $iconSize / [double]$sourceImage.Height)
            $iconWidth = [single]($sourceImage.Width * $iconScale)
            $iconHeight = [single]($sourceImage.Height * $iconScale)
            $iconRect = New-Object Drawing.RectangleF([single](($iconSize - $iconWidth) / 2), [single](($iconSize - $iconHeight) / 2), $iconWidth, $iconHeight)
            $graphics.DrawImage($sourceImage, $iconRect)
            $bitmap.Save($stream, [Drawing.Imaging.ImageFormat]::Png)
            $iconFrames.Add($stream.ToArray())
        } finally { $stream.Dispose(); $graphics.Dispose(); $bitmap.Dispose() }
    }
    $file = [IO.File]::Create($iconOutput)
    $writer = New-Object IO.BinaryWriter($file)
    try {
        $writer.Write([uint16]0); $writer.Write([uint16]1); $writer.Write([uint16]$iconSizes.Count)
        $iconOffset = [uint32](6 + 16 * $iconSizes.Count)
        for ($iconIndex = 0; $iconIndex -lt $iconSizes.Count; $iconIndex++) {
            $dimension = if ($iconSizes[$iconIndex] -eq 256) { [byte]0 } else { [byte]$iconSizes[$iconIndex] }
            $writer.Write($dimension); $writer.Write($dimension); $writer.Write([byte]0); $writer.Write([byte]0)
            $writer.Write([uint16]1); $writer.Write([uint16]32)
            $writer.Write([uint32]$iconFrames[$iconIndex].Length); $writer.Write($iconOffset)
            $iconOffset += [uint32]$iconFrames[$iconIndex].Length
        }
        foreach ($frame in $iconFrames) { $writer.Write([byte[]]$frame) }
    } finally { $writer.Dispose(); $file.Dispose() }
    Write-Output "Created icon.ico with $($iconSizes.Count) Windows icon sizes."
} finally { $sourceImage.Dispose() }
