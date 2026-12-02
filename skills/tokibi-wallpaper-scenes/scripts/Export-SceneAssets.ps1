[CmdletBinding()]
param(
    [Parameter(Mandatory)][string] $Source,
    [Parameter(Mandatory)][ValidatePattern('^[a-z][a-z0-9-]{0,31}$')][string] $SceneId,
    [Parameter(Mandatory)][string] $ArtDirectory,
    [string] $TexturePath,
    [ValidateCount(4, 4)][int[]] $TextureCrop,
    [switch] $Force
)

$ErrorActionPreference = 'Stop'
if ([bool]$TexturePath -ne [bool]$TextureCrop) {
    throw 'Provide both TexturePath and TextureCrop (x, y, width, height).'
}

Add-Type -AssemblyName System.Drawing
$artRoot = (Resolve-Path -LiteralPath $ArtDirectory).Path
$sourcePath = (Resolve-Path -LiteralPath $Source).Path
$standardPath = Join-Path $artRoot "$SceneId.jpg"
$qhdPath = Join-Path $artRoot "$SceneId-qhd.jpg"
$thumbnailPath = Join-Path $artRoot "$SceneId-thumb.jpg"
$outputs = @($standardPath, $qhdPath, $thumbnailPath)
if ($TexturePath) {
    $textureRoot = (Resolve-Path -LiteralPath (Split-Path -Parent $TexturePath)).Path
    $TexturePath = Join-Path $textureRoot (Split-Path -Leaf $TexturePath)
    $outputs += $TexturePath
}
if ($outputs | Where-Object { $_ -eq $sourcePath }) {
    throw 'The source must differ from every output.'
}
if (($outputs | Select-Object -Unique).Count -ne $outputs.Count) {
    throw 'Each output must have its own path.'
}
if (!$Force) {
    foreach ($path in $outputs) {
        if (Test-Path -LiteralPath $path) { throw "Output already exists: $path" }
    }
}
$codec = [Drawing.Imaging.ImageCodecInfo]::GetImageEncoders() | Where-Object MimeType -eq 'image/jpeg'

function Write-Jpeg([Drawing.Bitmap] $Bitmap, [string] $Path, [long] $Quality) {
    $parameters = [Drawing.Imaging.EncoderParameters]::new(1)
    try {
        $parameters.Param[0] = [Drawing.Imaging.EncoderParameter]::new([Drawing.Imaging.Encoder]::Quality, $Quality)
        $Bitmap.Save($Path, $codec, $parameters)
    } finally {
        $parameters.Dispose()
    }
    [pscustomobject]@{ Path = $Path; Width = $Bitmap.Width; Height = $Bitmap.Height; Bytes = (Get-Item -LiteralPath $Path).Length }
}

function Write-Variant([Drawing.Image] $Art, [string] $Path, [int] $Width, [int] $Height, [long] $Quality) {
    $bitmap = [Drawing.Bitmap]::new($Width, $Height, [Drawing.Imaging.PixelFormat]::Format24bppRgb)
    $graphics = [Drawing.Graphics]::FromImage($bitmap)
    $attributes = [Drawing.Imaging.ImageAttributes]::new()
    try {
        $graphics.InterpolationMode = [Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
        $graphics.PixelOffsetMode = [Drawing.Drawing2D.PixelOffsetMode]::HighQuality
        $attributes.SetWrapMode([Drawing.Drawing2D.WrapMode]::TileFlipXY)
        $scale = [Math]::Max($Width / $Art.Width, $Height / $Art.Height)
        $cropWidth = [single]($Width / $scale)
        $cropHeight = [single]($Height / $scale)
        $graphics.DrawImage($Art, [Drawing.Rectangle]::new(0, 0, $Width, $Height),
            [single](($Art.Width - $cropWidth) / 2), [single](($Art.Height - $cropHeight) / 2),
            $cropWidth, $cropHeight, [Drawing.GraphicsUnit]::Pixel, $attributes)
        Write-Jpeg $bitmap $Path $Quality
    } finally {
        $attributes.Dispose()
        $graphics.Dispose()
        $bitmap.Dispose()
    }
}

function Write-Texture([Drawing.Image] $Art, [string] $Path, [int[]] $Crop) {
    $bitmap = [Drawing.Bitmap]::new(512, 512, [Drawing.Imaging.PixelFormat]::Format24bppRgb)
    $graphics = [Drawing.Graphics]::FromImage($bitmap)
    try {
        $graphics.InterpolationMode = [Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
        $graphics.PixelOffsetMode = [Drawing.Drawing2D.PixelOffsetMode]::HighQuality
        foreach ($row in 0..1) {
            foreach ($column in 0..1) {
                $position = $graphics.Save()
                $graphics.TranslateTransform([single](512 * $column), [single](512 * $row))
                $graphics.ScaleTransform([single](1 - 2 * $column), [single](1 - 2 * $row))
                $graphics.DrawImage($Art, [Drawing.Rectangle]::new(0, 0, 256, 256),
                    $Crop[0], $Crop[1], $Crop[2], $Crop[3], [Drawing.GraphicsUnit]::Pixel)
                $graphics.Restore($position)
            }
        }
        Write-Jpeg $bitmap $Path 87
    } finally {
        $graphics.Dispose()
        $bitmap.Dispose()
    }
}

$image = [Drawing.Image]::FromFile($sourcePath)
try {
    if ([Math]::Abs($image.Width / $image.Height - 16 / 9) -gt 0.08) {
        throw 'Choose a landscape source close to 16:9.'
    }
    if ($TextureCrop -and ($TextureCrop[0] -lt 0 -or $TextureCrop[1] -lt 0 -or
        $TextureCrop[2] -le 0 -or $TextureCrop[3] -le 0 -or
        $TextureCrop[0] + $TextureCrop[2] -gt $image.Width -or
        $TextureCrop[1] + $TextureCrop[3] -gt $image.Height)) {
        throw 'TextureCrop must fit entirely inside the source.'
    }
    $ratio = [Math]::Min(1.0, [Math]::Min(1920 / $image.Width, 1080 / $image.Height))
    Write-Variant $image $standardPath ([Math]::Round($image.Width * $ratio)) ([Math]::Round($image.Height * $ratio)) 88
    Write-Variant $image $qhdPath 2560 1440 87
    Write-Variant $image $thumbnailPath 480 270 82
    if ($TexturePath) { Write-Texture $image $TexturePath $TextureCrop }
} finally {
    $image.Dispose()
}
